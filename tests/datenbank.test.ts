/**
 * Prüft Migration, Zugriffsregeln (RLS) und Import gegen eine echte Postgres-Instanz
 * im Speicher (PGlite). Supabase-Funktionen werden nachgebildet.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'fs';

const migration = readFileSync('supabase/migrations/20261213120000_create_studio_redaktionsplan.sql', 'utf8');
const migrationId = readFileSync('supabase/migrations/20261214120000_studio_approvals_id.sql', 'utf8');
const migrationStufe2 = readFileSync('supabase/migrations/20261214130000_studio_stufe2_ki_paket.sql', 'utf8');
const migrationStufe3 = readFileSync('supabase/migrations/20261214140000_studio_stufe3_themenfinder.sql', 'utf8');
const migrationStufe4 = readFileSync('supabase/migrations/20261214150000_studio_stufe4_nach_der_aufnahme.sql', 'utf8');
const migrationStufe5 = readFileSync('supabase/migrations/20261214160000_studio_stufe5_social_media.sql', 'utf8');
const migrationErgaenzungen = readFileSync('supabase/migrations/20261214170000_studio_ergaenzungen.sql', 'utf8');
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
  await db.exec(migrationStufe2);
  await db.exec(migrationStufe2); // muss wiederholbar sein
  await db.exec(migrationStufe3);
  await db.exec(migrationStufe3);
  await db.exec(migrationStufe4);
  await db.exec(migrationStufe4);
  await db.exec(migrationStufe5);
  await db.exec(migrationStufe5); // muss wiederholbar sein
  await db.exec(migrationErgaenzungen);
  await db.exec(migrationErgaenzungen); // muss wiederholbar sein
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

  it('Stufe 2: Admins legen Aufträge, Pakete und Fakten an, andere nicht', async () => {
    const run = await als('p@x.de', `INSERT INTO studio_runs (kind, topic_id, mode, prompt) VALUES ('paket', '${t33}', 'lokal', 'x') RETURNING id, created_by_email`);
    expect(run.rows[0].created_by_email).toBe('p@x.de');
    await als('p@x.de', `INSERT INTO studio_packages (topic_id, guide, run_id) VALUES ('${t33}', 'Leitfaden', '${run.rows[0].id}')`);
    await als('p@x.de', `INSERT INTO studio_facts (topic_id, claim, source_url) VALUES ('${t33}', '42 % nutzen TikTok', 'https://example.org')`);
    await expect(als('x@x.de', `INSERT INTO studio_runs (kind, mode, prompt) VALUES ('paket', 'lokal', 'x')`)).rejects.toThrow();
    expect((await als('x@x.de', 'SELECT * FROM studio_facts')).rows).toHaveLength(0);
    expect((await als('x@x.de', 'SELECT * FROM studio_prompt_templates')).rows).toHaveLength(0);
  });

  it('Stufe 2: Fakten nur mit http(s)-Links, Protokoll nicht löschbar', async () => {
    await expect(als('p@x.de', `INSERT INTO studio_facts (topic_id, claim, source_url) VALUES ('${t33}', 'x', 'javascript:alert(1)')`)).rejects.toThrow();
    await als('p@x.de', 'DELETE FROM studio_runs');
    expect((await als('p@x.de', 'SELECT count(*)::int AS n FROM studio_runs')).rows[0].n).toBeGreaterThan(0);
  });

  it('Stufe 2: Vorlagen und Einstellungen sind angelegt, Monatskosten werden summiert', async () => {
    const keys = (await als('p@x.de', 'SELECT key FROM studio_prompt_templates ORDER BY key')).rows.map(r => r.key);
    expect(keys).toEqual(['clips', 'paket', 'shownotes', 'social', 'stimmprofil', 'themen']);
    const s = (await als('p@x.de', 'SELECT monthly_limit_usd::float AS l FROM studio_ai_settings')).rows;
    expect(s).toEqual([{ l: 10 }]);
    await als('p@x.de', `INSERT INTO studio_runs (kind, mode, prompt, cost_usd) VALUES ('paket', 'server', 'x', 0.25), ('paket', 'server', 'y', 0.5)`);
    await db.exec(`INSERT INTO studio_runs (kind, mode, prompt, cost_usd, created_at) VALUES ('paket', 'server', 'alt', 99, now() - interval '40 days')`);
    const cost = (await als('p@x.de', 'SELECT studio_month_cost_usd()::float AS c')).rows[0].c;
    expect(cost).toBeCloseTo(0.75);
  });

  it('Stufe 4: Abschnitte und Clips nur für Admins, Paket-Felder vorhanden', async () => {
    await als('p@x.de', `INSERT INTO studio_transcript_segments (topic_id, start_ms, end_ms, speaker, text, source) VALUES ('${t33}', 0, 1000, 'Patrick', 'Hey', 'einzelspur')`);
    await expect(als('p@x.de', `INSERT INTO studio_transcript_segments (topic_id, start_ms, end_ms, text) VALUES ('${t33}', 5, 1, 'x')`)).rejects.toThrow();
    await als('p@x.de', `INSERT INTO studio_clips (topic_id, start_ms, end_ms, headline) VALUES ('${t33}', 1000, 30000, 'Clip')`);
    await als('p@x.de', `UPDATE studio_packages SET chapters = '00:00 Start', title_options = '["A"]', cut_plan = 'x' WHERE topic_id = '${t33}'`);
    expect((await als('x@x.de', 'SELECT * FROM studio_clips')).rows).toHaveLength(0);
    expect((await als('x@x.de', 'SELECT * FROM studio_transcript_segments')).rows).toHaveLength(0);
    for (const t of ['studio_transcript_segments', 'studio_clips']) {
      expect((await als('p@x.de', `SELECT id FROM ${t} ORDER BY id LIMIT 1`)).rows[0].id).toBeTruthy();
    }
  });

  it('Stufe 5: Social-Posts nur für Admins, Plattform/Status geprüft und im Backup lesbar', async () => {
    await als('p@x.de', `INSERT INTO studio_social_posts (topic_id, platform, scheduled_date, hook, body, status) VALUES ('${t33}', 'linkedin', '2027-01-12', 'These', 'Beitrag', 'geplant')`);
    await expect(als('p@x.de', `INSERT INTO studio_social_posts (topic_id, platform, body) VALUES ('${t33}', 'myspace', 'x')`)).rejects.toThrow();
    await expect(als('p@x.de', `INSERT INTO studio_social_posts (topic_id, platform, body, status) VALUES ('${t33}', 'instagram', 'x', 'ungueltig')`)).rejects.toThrow();
    await expect(als('x@x.de', `INSERT INTO studio_social_posts (topic_id, platform, body) VALUES ('${t33}', 'linkedin', 'x')`)).rejects.toThrow(/row-level security/);
    expect((await als('x@x.de', 'SELECT * FROM studio_social_posts')).rows).toHaveLength(0);
    expect((await als('p@x.de', 'SELECT id FROM studio_social_posts ORDER BY id LIMIT 1')).rows[0].id).toBeTruthy();
  });

  it('Ergänzungen: neue Kanäle, Abrufe pro Beitrag, Tageswerte, Gäste, Gastauftritte nur für Admins', async () => {
    await als('p@x.de', `INSERT INTO studio_social_posts (topic_id, platform, body, views) VALUES ('${t33}', 'tiktok', 'x', 120), ('${t33}', 'facebook', 'y', 0)`);
    await expect(als('p@x.de', `INSERT INTO studio_social_posts (topic_id, platform, body) VALUES ('${t33}', 'myspace', 'x')`)).rejects.toThrow();
    await expect(als('p@x.de', `INSERT INTO studio_social_posts (topic_id, platform, body, views) VALUES ('${t33}', 'tiktok', 'x', -1)`)).rejects.toThrow();
    const s = (await als('p@x.de', 'SELECT active_platforms, notify_email FROM studio_ai_settings')).rows[0];
    expect(s).toEqual({ active_platforms: ['tiktok', 'instagram', 'facebook'], notify_email: false });
    await als('p@x.de', `INSERT INTO studio_stats_daily (day, plays, suspicious) VALUES ('2026-12-04', 73, true)`);
    await expect(als('p@x.de', `INSERT INTO studio_stats_daily (day, plays) VALUES ('2026-12-04', 1)`)).rejects.toThrow();
    await als('p@x.de', `INSERT INTO studio_guests (topic_id, name, consent_status) VALUES ('${t33}', 'Dr. Gast', 'angefragt')`);
    await expect(als('p@x.de', `INSERT INTO studio_guests (name, consent_status) VALUES ('X', 'vielleicht')`)).rejects.toThrow();
    await als('p@x.de', `INSERT INTO studio_appearances (show_name, status) VALUES ('Anderer Podcast', 'angefragt')`);
    await expect(als('p@x.de', `INSERT INTO studio_appearances (show_name, link) VALUES ('X', 'javascript:x')`)).rejects.toThrow();
    for (const t of ['studio_stats_daily', 'studio_guests', 'studio_appearances']) {
      expect((await als('x@x.de', `SELECT * FROM ${t}`)).rows, t).toHaveLength(0);
      expect((await als('p@x.de', `SELECT id FROM ${t} ORDER BY id LIMIT 1`)).rows[0].id, t).toBeTruthy();
    }
    const tpl = (await als('p@x.de', "SELECT user_prompt FROM studio_prompt_templates WHERE key = 'social'")).rows[0].user_prompt;
    expect(tpl).toContain('{{kanaele}}');
  });
});
