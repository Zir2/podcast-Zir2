import { resolve } from 'node:path';
import { sql } from 'drizzle-orm';
import { migrate as runMigrations } from 'drizzle-orm/postgres-js/migrator';
import type { Db } from './db.ts';

export const MIGRATIONS_DIR = resolve(process.env.MIGRATIONS_DIR ?? 'db/migrations');

// Spielt alle noch nicht angewendeten Migrationen aus db/migrations ein (in
// einer Transaktion, also ganz oder gar nicht) und gibt ihre Anzahl zurueck.
// Laeuft bei jedem Serverstart; der Advisory Lock verhindert, dass zwei
// gleichzeitig startende Container sich in die Quere kommen.
export async function migrate(db: Db, log: (msg: string) => void = console.log): Promise<number> {
  // Zuerst eine einfache Abfrage: Ist die Datenbank nicht erreichbar, faellt
  // es hier mit dem passenden Fehlercode auf.
  await db.execute(sql`select 1`);

  const lock = await db.$client.reserve();
  try {
    await lock`select pg_advisory_lock(hashtext('zir:migrations'))`;
    try {
      const before = await appliedCount(db);
      await runMigrations(db, { migrationsFolder: MIGRATIONS_DIR });
      const applied = (await appliedCount(db)) - before;
      if (applied > 0) log(`${applied} Migration(en) angewendet.`);
      return applied;
    } finally {
      await lock`select pg_advisory_unlock(hashtext('zir:migrations'))`;
    }
  } finally {
    lock.release();
  }
}

async function appliedCount(db: Db): Promise<number> {
  const [table] = await db.execute<{ found: boolean }>(
    sql`select to_regclass('drizzle.__drizzle_migrations') is not null as found`
  );
  if (!table.found) return 0;
  const [row] = await db.execute<{ n: number }>(sql`select count(*)::int as n from drizzle.__drizzle_migrations`);
  return row.n;
}
