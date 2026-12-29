import { Hono } from 'hono';
import { isBackupTable } from '../../shared/backupTables.ts';
import type { Sql } from '../db.ts';
import { SyncAlreadyRunningError, type SyncResult } from '../rssSync.ts';
import {
  fail,
  hasPgCode,
  httpUrl,
  intParam,
  optionalInt,
  optionalString,
  readBody,
  requiredString,
  uuid,
  type AppEnv,
  type Body,
} from '../http.ts';
import { requireAdmin } from './auth.ts';

// Alles unter /api/admin verlangt eine gueltige Admin-Session.
export function adminApi(sql: Sql, runRssSync: () => Promise<SyncResult>) {
  const api = new Hono<AppEnv>();
  const adminOnly = requireAdmin(sql);
  // /api/admin/studio prueft selbst (Session oder Studio-Schluessel), siehe api/studio.ts
  api.use('*', (c, next) => (c.req.path.startsWith('/api/admin/studio/') ? next() : adminOnly(c, next)));

  // --- Transkriptionen ------------------------------------------------------

  api.put('/episodes/:id/transcription', async (c) => {
    const episodeId = uuid(c.req.param('id'), 'Episoden-ID');
    const text = requiredString(await readBody(c), 'transcription_text', { min: 0, max: 2_000_000 });
    try {
      await sql`
        insert into episode_transcriptions (episode_id, transcription_text)
        values (${episodeId}, ${text})
        on conflict (episode_id) do update
          set transcription_text = excluded.transcription_text, updated_at = now()
      `;
    } catch (error) {
      if (hasPgCode(error, '23503')) fail(404, 'Episode nicht gefunden.');
      throw error;
    }
    return c.json({ ok: true });
  });

  // --- Episoden-Links -------------------------------------------------------

  const linkFields = (body: Body, partial: boolean) => {
    const has = (key: string) => !partial || body[key] !== undefined;
    return {
      ...(has('title') && { title: requiredString(body, 'title', { max: 300 }) }),
      ...(has('url') && { url: httpUrl(body, 'url') }),
      ...(body.description !== undefined && { description: optionalString(body, 'description', { max: 2000 }) ?? '' }),
      ...(body.display_order !== undefined && { display_order: optionalInt(body, 'display_order', 0, 100_000) ?? 0 }),
    };
  };

  api.post('/episode-links', async (c) => {
    const body = await readBody(c);
    const link = { episode_id: uuid(body.episode_id, 'Episoden-ID'), ...linkFields(body, false) };
    try {
      const [created] = await sql`insert into episode_links ${sql(link)} returning *`;
      return c.json(created, 201);
    } catch (error) {
      if (hasPgCode(error, '23503')) fail(404, 'Episode nicht gefunden.');
      throw error;
    }
  });

  api.patch('/episode-links/:id', async (c) => {
    const id = uuid(c.req.param('id'), 'Link-ID');
    const updates = linkFields(await readBody(c), true);
    if (Object.keys(updates).length === 0) fail(400, 'Keine Aenderungen angegeben.');
    const [updated] = await sql`update episode_links set ${sql(updates)} where id = ${id} returning *`;
    if (!updated) fail(404, 'Link nicht gefunden.');
    return c.json(updated);
  });

  api.delete('/episode-links/:id', async (c) => {
    const id = uuid(c.req.param('id'), 'Link-ID');
    const deleted = await sql`delete from episode_links where id = ${id} returning id`;
    if (deleted.length === 0) fail(404, 'Link nicht gefunden.');
    return c.json({ ok: true });
  });

  // --- RSS-Sync -------------------------------------------------------------

  api.post('/rss-sync', async (c) => {
    try {
      return c.json(await runRssSync());
    } catch (error) {
      if (error instanceof SyncAlreadyRunningError) fail(409, error.message);
      throw error;
    }
  });

  // --- Analytics --------------------------------------------------------------
  // Zaehlen in der Datenbank statt im Browser. Vorher kamen die Rohzeilen in
  // den Browser, und Supabase hat bei 1000 Zeilen abgeschnitten - die Zahlen
  // im Dashboard waren deshalb nach oben gedeckelt.

  const since = (days: number) => sql`created_at >= now() - ${days} * interval '1 day'`;

  // Fruehere Aufrufe des Admin-Bereichs stehen noch in der Tabelle
  const publicPage = sql`page_path not like '/admin%'`;

  api.get('/analytics/stats', async (c) => {
    const days = intParam(c.req.query('days'), 7, 1, 3650);
    const [row] = await sql<{ sessions: number; page_views: number; events: number }[]>`
      select
        (select count(distinct session_id)::int from analytics_page_views where ${since(days)} and ${publicPage}) as sessions,
        (select count(*)::int from analytics_page_views where ${since(days)} and ${publicPage}) as page_views,
        (select count(*)::int from analytics_events where ${since(days)}) as events
    `;
    return c.json({
      totalSessions: row.sessions,
      totalPageViews: row.page_views,
      totalEvents: row.events,
      uniqueSessions: row.sessions,
    });
  });

  api.get('/analytics/popular-pages', async (c) => {
    const days = intParam(c.req.query('days'), 7, 1, 3650);
    const limit = intParam(c.req.query('limit'), 10, 1, 100);
    return c.json(
      await sql`
        select page_path, count(*)::int as view_count
        from analytics_page_views where ${since(days)} and ${publicPage}
        group by page_path order by view_count desc, page_path limit ${limit}
      `
    );
  });

  api.get('/analytics/event-summary', async (c) => {
    const days = intParam(c.req.query('days'), 7, 1, 3650);
    return c.json(
      await sql`
        select event_type, count(*)::int as event_count
        from analytics_events where ${since(days)}
        group by event_type order by event_count desc, event_type
      `
    );
  });

  api.get('/analytics/recent-events', async (c) => {
    const limit = intParam(c.req.query('limit'), 20, 1, 100);
    return c.json(
      await sql`
        select id, event_type, event_data, created_at
        from analytics_events order by created_at desc limit ${limit}
      `
    );
  });

  // --- Backup -----------------------------------------------------------------
  // Eine Tabelle pro Anfrage, damit die Backup-Seite den Fortschritt zeigen
  // kann. to_jsonb liefert Zeitstempel in voller Genauigkeit; die
  // Passwort-Hashes bleiben draussen.

  api.get('/backup/:table', async (c) => {
    const table = c.req.param('table');
    if (!isBackupTable(table)) fail(404, 'Unbekannte Tabelle.');
    const [{ rows }] = await sql<{ rows: unknown[] }[]>`
      select coalesce(json_agg(to_jsonb(t) - 'password_hash' order by t.id), '[]'::json) as rows
      from ${sql(table)} t
    `;
    return c.json(rows);
  });

  return api;
}
