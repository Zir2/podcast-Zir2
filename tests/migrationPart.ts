import { readFileSync } from 'fs';

/**
 * Teil von db/migrations/0002_studio.sql, der aus einer bestimmten
 * Supabase-Migration stammt (Markierung "-- ===== aus supabase/migrations/<name> =====").
 */
export function migrationPart(name: string): string {
  const sql = readFileSync('db/migrations/0002_studio.sql', 'utf8');
  const marker = `-- ===== aus supabase/migrations/${name} =====`;
  const start = sql.indexOf(marker);
  if (start < 0) throw new Error(`Abschnitt ${name} fehlt in 0002_studio.sql`);
  const next = sql.indexOf('-- ===== aus supabase/migrations/', start + marker.length);
  return sql.slice(start, next < 0 ? undefined : next);
}
