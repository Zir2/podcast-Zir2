import { hashPassword } from './auth.ts';
import type { Sql } from './db.ts';

// Fester Admin fuer die lokale Entwicklung, damit man sich ohne Einrichtung
// anmelden kann. Die Zugangsdaten stehen bewusst im (oeffentlichen) Repo -
// deshalb greift das nur, wenn BEIDES zutrifft:
//   1. DEV_ADMIN=1 ist gesetzt (nur in scripts/dev.mjs und docker-compose.yaml)
//   2. die Datenbank laeuft lokal (localhost oder der Compose-Dienst "db")
// In Coolify ist keins von beidem der Fall.
export const DEV_ADMIN_EMAIL = 'admin@zir.test';
export const DEV_ADMIN_PASSWORD = 'zukunft';

const LOCAL_DB_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]', 'db']);

export async function ensureDevAdmin(sql: Sql, databaseUrl: string): Promise<void> {
  if (process.env.DEV_ADMIN !== '1') return;

  const host = new URL(databaseUrl).hostname;
  if (!LOCAL_DB_HOSTS.has(host)) {
    console.warn(`DEV_ADMIN=1 ignoriert: Datenbank-Host "${host}" ist nicht lokal.`);
    return;
  }

  // Bei jedem Start neu setzen, damit das Passwort immer stimmt - auch nach
  // einem Backup-Import, der den Eintrag entfernt hat.
  await sql`
    insert into admin_users (email, password_hash)
    values (${DEV_ADMIN_EMAIL}, ${await hashPassword(DEV_ADMIN_PASSWORD)})
    on conflict (lower(email)) do update set password_hash = excluded.password_hash
  `;
  console.log(`Lokaler Admin-Login: ${DEV_ADMIN_EMAIL} / ${DEV_ADMIN_PASSWORD}`);
}
