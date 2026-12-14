import { readdir, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { Sql } from './db.ts';

export const MIGRATIONS_DIR = resolve(process.env.MIGRATIONS_DIR ?? 'db/migrations');

// Spielt alle noch nicht angewendeten Dateien aus db/migrations in
// alphabetischer Reihenfolge ein - alles in einer Transaktion, also ganz
// oder gar nicht. Laeuft bei jedem Serverstart; der Advisory Lock verhindert,
// dass zwei gleichzeitig startende Container sich in die Quere kommen.
export async function migrate(sql: Sql, log: (msg: string) => void = console.log): Promise<string[]> {
  const files = (await readdir(MIGRATIONS_DIR)).filter((f) => f.endsWith('.sql')).sort();

  return sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtext('zir:migrations'))`;
    await tx`
      create table if not exists schema_migrations (
        name text primary key,
        applied_at timestamptz not null default now()
      )
    `;

    const done = new Set((await tx<{ name: string }[]>`select name from schema_migrations`).map((r) => r.name));
    const applied: string[] = [];

    for (const file of files) {
      if (done.has(file)) continue;
      const content = await readFile(join(MIGRATIONS_DIR, file), 'utf8');
      await tx.unsafe(content).simple();
      await tx`insert into schema_migrations (name) values (${file})`;
      applied.push(file);
      log(`Migration angewendet: ${file}`);
    }

    return applied;
  });
}
