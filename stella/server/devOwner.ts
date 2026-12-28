import { hashPassword } from '../../server/auth.ts';
import type { Sql } from '../../server/db.ts';
import { DEV_ADMIN_EMAIL, DEV_ADMIN_PASSWORD } from '../../server/devAdmin.ts';

// Lokaler Besitzer fuer die Entwicklung - dieselben, bewusst oeffentlichen
// Zugangsdaten wie der lokale Admin der Webseite (AGENTS.md Regel 3). Greift nur,
// wenn STELLA_DEV_OWNER=1 gesetzt ist UND die Datenbank lokal laeuft.
// In Coolify nie setzen.
const LOCAL_DB_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]', 'db']);

export async function ensureDevOwner(sql: Sql, databaseUrl: string): Promise<void> {
  if (process.env.STELLA_DEV_OWNER !== '1') return;
  const host = new URL(databaseUrl).hostname;
  if (!LOCAL_DB_HOSTS.has(host)) {
    console.warn(`STELLA_DEV_OWNER=1 ignoriert: Datenbank-Host "${host}" ist nicht lokal.`);
    return;
  }
  await sql`
    insert into users (email, password_hash) values (${DEV_ADMIN_EMAIL}, ${await hashPassword(DEV_ADMIN_PASSWORD)})
    on conflict (lower(email)) do update set password_hash = excluded.password_hash
  `;
  console.log(`Lokaler Stella-Login: ${DEV_ADMIN_EMAIL} / ${DEV_ADMIN_PASSWORD}`);
}
