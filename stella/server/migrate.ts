import { readdir, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { Sql } from '../../server/db.ts';

// Wie server/migrate.ts der Webseite, aber eigenes Verzeichnis und eigener Lock.
// Alles in einer Transaktion: ganz oder gar nicht. Ein Fehler beendet den Start
// (index.ts), der Healthcheck wird nie gruen, Coolify rollt zurueck.
export function migrationsDir(): string {
  return resolve(process.env.STELLA_MIGRATIONS_DIR ?? 'stella/db/migrations');
}

export async function migrate(sql: Sql, log: (msg: string) => void = console.log, dir = migrationsDir()): Promise<string[]> {
  const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort();

  return sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtext('stella:migrations'))`;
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
      await tx.unsafe(await readFile(join(dir, file), 'utf8')).simple();
      await tx`insert into schema_migrations (name) values (${file})`;
      applied.push(file);
      log(`Stella-Migration angewendet: ${file}`);
    }
    return applied;
  });
}
