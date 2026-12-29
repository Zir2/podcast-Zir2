import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import { hashStudioToken } from './api/studio.ts';
import { hashPassword, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH, setAdminPassword } from './auth.ts';
import { closeDb, createDb, dbError, requireDatabaseUrl } from './db.ts';
import { importBackup } from './importBackup.ts';
import { migrate } from './migrate.ts';
import { admin_sessions, admin_users, studio_api_tokens, studio_members } from './schema.ts';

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

const db = createDb(requireDatabaseUrl());

// Gross- und Kleinschreibung der Adresse spielt keine Rolle
const adminByEmail = (email: string) => eq(sql`lower(${admin_users.email})`, email.toLowerCase());

try {
  switch (command) {
    case 'migrate': {
      if ((await migrate(db)) === 0) console.log('Schema ist aktuell.');
      break;
    }

    case 'import-backup': {
      const file = args.find((a) => !a.startsWith('--'));
      if (!file) throw new Error('Pfad zur Backup-Datei fehlt.');
      await migrate(db);
      const backup = JSON.parse(await readFile(file, 'utf8'));
      const counts = await importBackup(db, backup, { replace: args.includes('--replace') });
      console.log(`Backup vom ${backup.created_at} eingespielt:`);
      for (const [table, count] of Object.entries(counts)) console.log(`  ${table.padEnd(24)} ${count}`);
      console.log('\nPasswoerter stehen nicht im Backup. Login einrichten mit: npm run admin:password -- <email>');
      break;
    }

    case 'admin-password': {
      const email = args[0]?.trim();
      if (!email || !email.includes('@')) throw new Error('E-Mail-Adresse fehlt.');
      await migrate(db);

      const password = await readPassword('Neues Passwort: ');
      if (password.length < PASSWORD_MIN_LENGTH || password.length > PASSWORD_MAX_LENGTH) {
        throw new Error(`Das Passwort muss ${PASSWORD_MIN_LENGTH} bis ${PASSWORD_MAX_LENGTH} Zeichen lang sein.`);
      }
      if (process.stdin.isTTY && (await readPassword('Wiederholen:    ')) !== password) {
        throw new Error('Die Passwoerter stimmen nicht ueberein.');
      }

      const hash = await hashPassword(password);
      const created = await setAdminPassword(db, email, hash);
      // Bestehende Sitzungen beenden - wer das alte Passwort kannte, fliegt raus.
      const [admin] = await db.select({ id: admin_users.id }).from(admin_users).where(adminByEmail(email));
      await db.delete(admin_sessions).where(eq(admin_sessions.admin_id, admin.id));
      console.log(created ? `Admin ${email} angelegt.` : `Passwort fuer ${email} gesetzt.`);
      break;
    }

    case 'studio-token': {
      const email = args[0]?.trim();
      const name = args.slice(1).join(' ').trim() || 'Connector';
      if (!email || !email.includes('@')) throw new Error('E-Mail-Adresse des Admins fehlt.');
      await migrate(db);
      const [admin] = await db.select({ id: admin_users.id }).from(admin_users).where(adminByEmail(email));
      if (!admin) throw new Error(`Kein Admin mit ${email}. Erst anlegen: npm run admin:password -- ${email}`);
      const token = `zir_${randomBytes(32).toString('base64url')}`;
      await db
        .insert(studio_api_tokens)
        .values({ name: name.slice(0, 100), token_hash: hashStudioToken(token), admin_id: admin.id });
      console.log(`Studio-Schluessel "${name}" fuer ${email}:\n\n  ${token}\n`);
      console.log('Er wird nur jetzt angezeigt. Nicht ins Repo, nicht in Chats kopieren.');
      console.log('Gilt nur fuer /api/admin/studio. Anzeigen/Sperren: node server/cli.ts studio-token-list bzw. studio-token-revoke <id>');
      break;
    }

    case 'studio-token-list': {
      const { id, name, created_at, last_used_at, revoked_at } = studio_api_tokens;
      const rows = await db
        .select({ id, name, email: admin_users.email, created_at, last_used_at, revoked_at })
        .from(studio_api_tokens)
        .innerJoin(admin_users, eq(admin_users.id, studio_api_tokens.admin_id))
        .orderBy(asc(created_at));
      if (rows.length === 0) console.log('Keine Studio-Schluessel.');
      for (const r of rows) {
        console.log(`${r.id}  ${r.revoked_at ? 'GESPERRT' : 'aktiv   '}  ${r.name} (${r.email}), zuletzt genutzt: ${r.last_used_at ?? 'nie'}`);
      }
      break;
    }

    case 'studio-token-revoke': {
      const id = args[0]?.trim() ?? '';
      if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error('ID des Schluessels fehlt (siehe studio-token-list).');
      const rows = await db
        .update(studio_api_tokens)
        .set({ revoked_at: sql`now()` })
        .where(and(eq(studio_api_tokens.id, id), isNull(studio_api_tokens.revoked_at)))
        .returning({ id: studio_api_tokens.id });
      console.log(rows.length ? 'Schluessel gesperrt.' : 'Kein aktiver Schluessel mit dieser ID.');
      break;
    }

    case 'seed': {
      const file = args[0];
      if (!file || !file.endsWith('.sql')) throw new Error('Pfad zur .sql-Datei fehlt (z. B. db/seed/studio_import_redaktionsplan.sql).');
      await migrate(db);
      // Die Seed-Dateien bringen ihr eigenes BEGIN/COMMIT mit und sind mehrfach ausfuehrbar.
      // Fertiges SQL mit mehreren Befehlen - dafuer direkt der Treiber unter Drizzle.
      await db.$client.unsafe(await readFile(file, 'utf8')).simple();
      console.log(`${file} eingespielt.`);
      break;
    }

    case 'studio-member': {
      const email = args[0]?.trim();
      const name = args.slice(1).join(' ').trim();
      if (!email || !email.includes('@') || !name) throw new Error('Aufruf: studio-member <email> <Name>');
      await migrate(db);
      await db
        .insert(studio_members)
        .values({ email, name: name.slice(0, 100) })
        .onConflictDoUpdate({ target: studio_members.email, set: { name: name.slice(0, 100) } });
      console.log(`Studio-Mitglied ${email} heisst jetzt "${name}".`);
      break;
    }

    default:
      console.error(`Unbekannter Befehl: ${command}\n\n${USAGE}`);
      process.exitCode = 1;
  }
} catch (error) {
  const cause = dbError(error);
  console.error(`Fehler: ${cause instanceof Error ? cause.message : String(cause)}`);
  process.exitCode = 1;
} finally {
  await closeDb(db);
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
