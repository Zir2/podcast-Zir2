/**
 * Prüft Migration, Zugriffsregeln (RLS) und Import gegen eine echte Postgres-Instanz
 * im Speicher (PGlite). Supabase-Funktionen werden nachgebildet.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'fs';

const migration = readFileSync('supabase/migrations/20261213120000_create_studio_redaktionsplan.sql', 'utf8');
const migrationId = readFileSync('supabase/migrations/20261214120000_studio_approvals_id.sql', 'utf8');
const importSql = readFileSync('supabase/seed/studio_import_redaktionsplan.sql', 'utf8');
const db = new PGlite();

async function als(email: string, sql: string) {
  await db.exec(`SET ROLE authenticated; SELECT set_config('request.jwt.claims', '${JSON.stringify({ email })}', false);`);
  try {
    return await db.query<Record<string, unknown>>(sql);
  } finally {
    await db.exec('RESET ROLE');
  }
}

let t33 = '';
let mP = '';
let mT = '';

beforeAll(async () => {
  await db.exec(`
    CREATE ROLE authenticated; CREATE ROLE anon; CREATE SCHEMA auth;
    CREATE TABLE public.admin_users (email text PRIMARY KEY);
    CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS
      $$ SELECT coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
    CREATE FUNCTION public.is_admin() RETURNS boolean LANGUAGE sql SECURITY DEFINER STABLE AS
      $$ SELECT EXISTS (SELECT 1 FROM admin_users WHERE email = auth.jwt() ->> 'email') $$;
    GRANT USAGE ON SCHEMA auth TO authenticated;
    GRANT EXECUTE ON FUNCTION auth.jwt() TO authenticated;
  `);
  await db.exec(migration);
  await db.exec(migration); // muss wiederholbar sein
  await db.exec(migrationId);
  await db.exec(migrationId); // muss wiederholbar sein
  await db.exec(`
    INSERT INTO admin_users VALUES ('p@x.de'), ('t@x.de');
    INSERT INTO studio_members (email, name) VALUES ('p@x.de', 'Patrick'), ('t@x.de', 'Tobias');
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
    GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO authenticated;
  `);
  await db.exec(importSql);
  await db.exec(importSql); // darf nichts doppelt anlegen
  t33 = (await db.query<{ id: string }>('SELECT id FROM studio_topics WHERE episode_number = 33')).rows[0].id;
  mP = (await db.query<{ id: string }>("SELECT id FROM studio_members WHERE name = 'Patrick'")).rows[0].id;
  mT = (await db.query<{ id: string }>("SELECT id FROM studio_members WHERE name = 'Tobias'")).rows[0].id;
});

describe('Datenbank', () => {
  it('importiert den Redaktionsplan genau einmal', async () => {
    const r = await db.query<{ n: number; pub: number }>(
      "SELECT count(*)::int AS n, count(*) FILTER (WHERE status = 'veroeffentlicht')::int AS pub FROM studio_topics");
    expect(r.rows[0]).toEqual({ n: 53, pub: 32 });
  });

  it('lässt jeden nur die eigene Freigabe setzen', async () => {
    await als('p@x.de', `INSERT INTO studio_approvals (topic_id, member_id, color) VALUES ('${t33}', '${mP}', 'gruen')`);
    await expect(als('p@x.de',
      `INSERT INTO studio_approvals (topic_id, member_id, color) VALUES ('${t33}', '${mT}', 'gruen')`))
      .rejects.toThrow(/row-level security/);
  });

  it('verlangt bei Gelb oder Rot einen Kommentar', async () => {
    await expect(als('t@x.de',
      `INSERT INTO studio_approvals (topic_id, member_id, color) VALUES ('${t33}', '${mT}', 'gelb')`))
      .rejects.toThrow(/comment_required/);
    await als('t@x.de',
      `INSERT INTO studio_approvals (topic_id, member_id, color, comment) VALUES ('${t33}', '${mT}', 'gelb', 'schärfen')`);
  });

  it('sperrt Nicht-Admins aus', async () => {
    expect((await als('fremd@x.de', 'SELECT count(*)::int AS n FROM studio_topics')).rows[0].n).toBe(0);
    await expect(als('fremd@x.de', "INSERT INTO studio_topics (title) VALUES ('x')")).rejects.toThrow(/row-level security/);
  });

  it('schreibt den Verlauf automatisch und schützt ihn', async () => {
    await als('t@x.de', `UPDATE studio_topics SET status = 'angenommen' WHERE id = '${t33}'`);
    const h = await als('p@x.de',
      `SELECT action, field, new_value, changed_by_email FROM studio_topic_history WHERE topic_id = '${t33}' ORDER BY id`);
    expect(h.rows).toContainEqual({ action: 'geaendert', field: 'status', new_value: 'angenommen', changed_by_email: 't@x.de' });
    expect(h.rows).toContainEqual({ action: 'freigabe', field: 'Tobias', new_value: 'gelb: schärfen', changed_by_email: 't@x.de' });
    await expect(als('p@x.de', `INSERT INTO studio_topic_history (topic_id, action) VALUES ('${t33}', 'geaendert')`))
      .rejects.toThrow(/row-level security/);
  });

  it('liefert jede Tabelle für das Backup mit id-Spalte (Admin darf lesen)', async () => {
    for (const t of ['studio_members', 'studio_topics', 'studio_approvals', 'studio_topic_history']) {
      const r = await als('p@x.de', `SELECT id FROM ${t} ORDER BY id LIMIT 1`);
      expect(r.rows.length, t).toBeGreaterThan(0);
      expect(r.rows[0].id, t).toBeTruthy();
    }
  });
});
