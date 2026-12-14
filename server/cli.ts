import { readFile } from 'node:fs/promises';
import { hashPassword, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from './auth.ts';
import { createDb, requireDatabaseUrl } from './db.ts';
import { importBackup } from './importBackup.ts';
import { migrate } from './migrate.ts';

// Verwaltungsbefehle. Lokal ueber npm-Skripte (siehe package.json), im
// Container direkt:  node cli.mjs <befehl>

const USAGE = `Befehle:
  migrate                          Datenbankschema auf den neuesten Stand bringen
  import-backup <datei> [--replace] JSON-Backup von /admin/backup einspielen
  admin-password <email>           Passwort fuer einen Admin setzen (legt ihn bei Bedarf an)`;

const [command, ...args] = process.argv.slice(2);

if (!command || command === '--help' || command === '-h') {
  console.log(USAGE);
  process.exit(command ? 0 : 1);
}

const sql = createDb(requireDatabaseUrl());

try {
  switch (command) {
    case 'migrate': {
      const applied = await migrate(sql);
      console.log(applied.length ? `${applied.length} Migration(en) angewendet.` : 'Schema ist aktuell.');
      break;
    }

    case 'import-backup': {
      const file = args.find((a) => !a.startsWith('--'));
      if (!file) throw new Error('Pfad zur Backup-Datei fehlt.');
      await migrate(sql);
      const backup = JSON.parse(await readFile(file, 'utf8'));
      const counts = await importBackup(sql, backup, { replace: args.includes('--replace') });
      console.log(`Backup vom ${backup.created_at} eingespielt:`);
      for (const [table, count] of Object.entries(counts)) console.log(`  ${table.padEnd(24)} ${count}`);
      console.log('\nPasswoerter stehen nicht im Backup. Login einrichten mit: npm run admin:password -- <email>');
      break;
    }

    case 'admin-password': {
      const email = args[0]?.trim();
      if (!email || !email.includes('@')) throw new Error('E-Mail-Adresse fehlt.');
      await migrate(sql);

      const password = await readPassword('Neues Passwort: ');
      if (password.length < PASSWORD_MIN_LENGTH || password.length > PASSWORD_MAX_LENGTH) {
        throw new Error(`Das Passwort muss ${PASSWORD_MIN_LENGTH} bis ${PASSWORD_MAX_LENGTH} Zeichen lang sein.`);
      }
      if (process.stdin.isTTY && (await readPassword('Wiederholen:    ')) !== password) {
        throw new Error('Die Passwoerter stimmen nicht ueberein.');
      }

      const hash = await hashPassword(password);
      const [row] = await sql<{ created: boolean }[]>`
        insert into admin_users (email, password_hash) values (${email}, ${hash})
        on conflict (lower(email)) do update set password_hash = excluded.password_hash
        returning (xmax = 0) as created
      `;
      // Bestehende Sitzungen beenden - wer das alte Passwort kannte, fliegt raus.
      await sql`
        delete from admin_sessions
        where admin_id = (select id from admin_users where lower(email) = lower(${email}))
      `;
      console.log(row.created ? `Admin ${email} angelegt.` : `Passwort fuer ${email} gesetzt.`);
      break;
    }

    default:
      console.error(`Unbekannter Befehl: ${command}\n\n${USAGE}`);
      process.exitCode = 1;
  }
} catch (error) {
  console.error(`Fehler: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
} finally {
  await sql.end({ timeout: 5 });
}

// Liest ein Passwort, ohne es im Terminal anzuzeigen. Ohne Terminal (z. B.
// per Pipe) wird die erste Zeile von stdin genommen.
async function readPassword(prompt: string): Promise<string> {
  const stdin = process.stdin;

  if (!stdin.isTTY) {
    let data = '';
    for await (const chunk of stdin) {
      data += chunk;
      if (data.includes('\n')) break;
    }
    return data.split(/\r?\n/)[0];
  }

  process.stdout.write(prompt);
  stdin.setRawMode(true);
  stdin.resume();
  stdin.setEncoding('utf8');

  return new Promise((resolve, reject) => {
    let value = '';
    const onData = (chunk: string) => {
      for (const char of chunk) {
        if (char === '\r' || char === '\n') {
          cleanup();
          process.stdout.write('\n');
          resolve(value);
          return;
        }
        if (char === '\u0003') {
          cleanup();
          process.stdout.write('\n');
          reject(new Error('Abgebrochen.'));
          return;
        }
        if (char === '\u007f' || char === '\b') value = value.slice(0, -1);
        else value += char;
      }
    };
    const cleanup = () => {
      stdin.off('data', onData);
      stdin.setRawMode(false);
      stdin.pause();
    };
    stdin.on('data', onData);
  });
}
