import { hashPassword, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '../../server/auth.ts';
import { createDb, requireDatabaseUrl } from '../../server/db.ts';
import { audit, issueToken } from './auth.ts';
import { migrate } from './migrate.ts';

// Verwaltungsbefehle fuer Stella. Lokal: npm run stella:<befehl>,
// im Container: node cli.mjs <befehl>. Stella hat keine Registrierung -
// der Besitzer entsteht nur hier.

const USAGE = `Befehle:
  migrate              Stella-Datenbankschema auf den neuesten Stand bringen
  owner <email>        Besitzer anlegen oder sein Passwort neu setzen
  token <name> [projekt-id]
                       API-Schluessel ausstellen (mit Projekt-ID: nur fuer dieses Projekt).
                       Der Schluessel wird nur einmal angezeigt.`;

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
    case 'owner': {
      const email = args[0]?.trim();
      if (!email || !email.includes('@')) throw new Error('E-Mail-Adresse fehlt: npm run stella:owner -- <email>');
      await migrate(sql);
      const others = await sql<{ email: string }[]>`select email from users where lower(email) <> lower(${email})`;
      if (others.length) throw new Error(`Stella hat schon einen Besitzer (${others.length}). Nur ein Konto ist vorgesehen.`);
      const password = await readPassword('Neues Passwort: ');
      if (password.length < PASSWORD_MIN_LENGTH || password.length > PASSWORD_MAX_LENGTH) {
        throw new Error(`Das Passwort muss ${PASSWORD_MIN_LENGTH} bis ${PASSWORD_MAX_LENGTH} Zeichen lang sein.`);
      }
      if (process.stdin.isTTY && (await readPassword('Wiederholen:    ')) !== password) {
        throw new Error('Die Passwoerter stimmen nicht ueberein.');
      }
      const [user] = await sql<{ id: string; email: string }[]>`
        insert into users (email, password_hash) values (${email}, ${await hashPassword(password)})
        on conflict (lower(email)) do update set password_hash = excluded.password_hash
        returning id, email
      `;
      await sql`delete from sessions where user_id = ${user.id}`;
      await audit(sql, user, 'cli', 'set-password', 'user', user.id);
      console.log(`Besitzer ${user.email} eingerichtet. Alte Sitzungen sind abgemeldet.`);
      break;
    }
    case 'token': {
      const name = args[0]?.trim();
      if (!name) throw new Error('Name fehlt: npm run stella:token -- <name> [projekt-id]');
      const projectId = args[1]?.trim() || null;
      await migrate(sql);
      const [owner] = await sql<{ id: string; email: string }[]>`select id, email from users order by created_at limit 1`;
      if (!owner) throw new Error('Es gibt noch keinen Besitzer. Zuerst: npm run stella:owner -- <email>');
      if (projectId) {
        if (!/^[0-9a-f-]{36}$/i.test(projectId)) throw new Error('Die Projekt-ID ist keine gueltige ID.');
        const [p] = await sql`select id from projects where id = ${projectId} and owner_id = ${owner.id}`;
        if (!p) throw new Error('Projekt nicht gefunden.');
      }
      const { token, row } = await issueToken(sql, owner.id, name, projectId);
      await audit(sql, owner, 'cli', 'create', 'api_token', row.id, { name, project_id: projectId });
      console.log(projectId ? `Projektschluessel "${name}" ausgestellt:` : `Besitzerweiter Schluessel "${name}" ausgestellt (so maechtig wie das Passwort):`);
      console.log(token);
      console.log('Er wird nicht noch einmal angezeigt.');
      break;
    }
    default:
      console.log(USAGE);
      process.exitCode = 1;
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  await sql.end({ timeout: 5 });
}

// Kopie aus server/cli.ts (dort nicht exportiert, weil die Datei beim Import losliefe).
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
