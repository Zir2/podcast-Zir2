import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { hashStudioToken } from './api/studio.ts';
import { hashPassword, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from './auth.ts';
import { createDb, requireDatabaseUrl } from './db.ts';
import { importBackup } from './importBackup.ts';
import { migrate } from './migrate.ts';

// Verwaltungsbefehle. Lokal ueber npm-Skripte (siehe package.json), im
// Container direkt:  node cli.mjs <befehl>

const USAGE = `Befehle:
  migrate                          Datenbankschema auf den neuesten Stand bringen
  import-backup <datei> [--replace] JSON-Backup von /admin/backup einspielen
  admin-password <email>           Passwort fuer einen Admin setzen (legt ihn bei Bedarf an)
  studio-token <email> <name>      Studio-Schluessel fuer den Connector erzeugen (nur /api/admin/studio)
  studio-token-list                Studio-Schluessel anzeigen (ohne Klartext)
  studio-token-revoke <id>         Studio-Schluessel sperren
  studio-member <email> <Name>     Anzeigenamen im Studio setzen (z. B. "Patrick")
  seed <datei.sql>                 SQL-Datei aus db/seed/ einspielen (z. B. Redaktionsplan, fehlende Transkripte)`;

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

    case 'studio-token': {
      const email = args[0]?.trim();
      const name = args.slice(1).join(' ').trim() || 'Connector';
      if (!email || !email.includes('@')) throw new Error('E-Mail-Adresse des Admins fehlt.');
      await migrate(sql);
      const [admin] = await sql<{ id: string }[]>`select id from admin_users where lower(email) = lower(${email})`;
      if (!admin) throw new Error(`Kein Admin mit ${email}. Erst anlegen: npm run admin:password -- ${email}`);
      const token = `zir_${randomBytes(32).toString('base64url')}`;
      await sql`
        insert into studio_api_tokens (name, token_hash, admin_id)
        values (${name.slice(0, 100)}, ${hashStudioToken(token)}, ${admin.id})
      `;
      console.log(`Studio-Schluessel "${name}" fuer ${email}:\n\n  ${token}\n`);
      console.log('Er wird nur jetzt angezeigt. Nicht ins Repo, nicht in Chats kopieren.');
      console.log('Gilt nur fuer /api/admin/studio. Anzeigen/Sperren: node server/cli.ts studio-token-list bzw. studio-token-revoke <id>');
      break;
    }

    case 'studio-token-list': {
      const rows = await sql<{ id: string; name: string; email: string; created_at: string; last_used_at: string | null; revoked_at: string | null }[]>`
        select t.id, t.name, a.email, t.created_at, t.last_used_at, t.revoked_at
        from studio_api_tokens t join admin_users a on a.id = t.admin_id order by t.created_at
      `;
      if (rows.length === 0) console.log('Keine Studio-Schluessel.');
      for (const r of rows) {
        console.log(`${r.id}  ${r.revoked_at ? 'GESPERRT' : 'aktiv   '}  ${r.name} (${r.email}), zuletzt genutzt: ${r.last_used_at ?? 'nie'}`);
      }
      break;
    }

    case 'studio-token-revoke': {
      const id = args[0]?.trim() ?? '';
      if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error('ID des Schluessels fehlt (siehe studio-token-list).');
      const rows = await sql`update studio_api_tokens set revoked_at = now() where id = ${id} and revoked_at is null returning id`;
      console.log(rows.length ? 'Schluessel gesperrt.' : 'Kein aktiver Schluessel mit dieser ID.');
      break;
    }

    case 'seed': {
      const file = args[0];
      if (!file || !file.endsWith('.sql')) throw new Error('Pfad zur .sql-Datei fehlt (z. B. db/seed/studio_import_redaktionsplan.sql).');
      await migrate(sql);
      // Die Seed-Dateien bringen ihr eigenes BEGIN/COMMIT mit und sind mehrfach ausfuehrbar.
      await sql.unsafe(await readFile(file, 'utf8')).simple();
      console.log(`${file} eingespielt.`);
      break;
    }

    case 'studio-member': {
      const email = args[0]?.trim();
      const name = args.slice(1).join(' ').trim();
      if (!email || !email.includes('@') || !name) throw new Error('Aufruf: studio-member <email> <Name>');
      await migrate(sql);
      await sql`
        insert into studio_members (email, name) values (${email}, ${name.slice(0, 100)})
        on conflict (email) do update set name = excluded.name
      `;
      console.log(`Studio-Mitglied ${email} heisst jetzt "${name}".`);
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
