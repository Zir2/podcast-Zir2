import { Hono } from 'hono';
import { isBackupTable } from '../../shared/backupTables.ts';
import { importBackup } from '../importBackup.ts';
import { and, asc, count, countDistinct, desc, eq, gte, notLike, sql } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';
import { dbError, type Db } from '../db.ts';
import * as schema from '../schema.ts';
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
const { analytics_events, analytics_page_views, episode_links, episode_transcriptions } = schema;

export function adminApi(db: Db, runRssSync: () => Promise<SyncResult>) {
  const api = new Hono<AppEnv>();
  const adminOnly = requireAdmin(db);
  // /api/admin/studio prueft selbst (Session oder Studio-Schluessel), siehe api/studio.ts
  api.use('*', (c, next) => (c.req.path.startsWith('/api/admin/studio/') ? next() : adminOnly(c, next)));

  // --- Transkriptionen ------------------------------------------------------

  api.put('/episodes/:id/transcription', async (c) => {
    const episodeId = uuid(c.req.param('id'), 'Folgen-ID');
    const text = requiredString(await readBody(c), 'transcription_text', { min: 0, max: 2_000_000 });
    try {
      await db
        .insert(episode_transcriptions)
        .values({ episode_id: episodeId, transcription_text: text })
        .onConflictDoUpdate({
          target: episode_transcriptions.episode_id,
          set: { transcription_text: text, updated_at: sql`now()` },
        });
    } catch (error) {
      if (hasPgCode(error, '23503')) fail(404, 'Folge nicht gefunden.');
      throw error;
    }
    return c.json({ ok: true });
  });

  // --- Folgen-Links -------------------------------------------------------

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
    const link = { episode_id: uuid(body.episode_id, 'Folgen-ID'), ...linkFields(body, false) };
    try {
      const [created] = await db
        .insert(episode_links)
        .values(link as typeof episode_links.$inferInsert)
        .returning();
      return c.json(created, 201);
    } catch (error) {
      if (hasPgCode(error, '23503')) fail(404, 'Folge nicht gefunden.');
      throw error;
    }
  });

  api.patch('/episode-links/:id', async (c) => {
    const id = uuid(c.req.param('id'), 'Link-ID');
    const updates = linkFields(await readBody(c), true);
    if (Object.keys(updates).length === 0) fail(400, 'Keine Aenderungen angegeben.');
    const [updated] = await db.update(episode_links).set(updates).where(eq(episode_links.id, id)).returning();
    if (!updated) fail(404, 'Link nicht gefunden.');
    return c.json(updated);
  });

  api.delete('/episode-links/:id', async (c) => {
    const id = uuid(c.req.param('id'), 'Link-ID');
    const deleted = await db.delete(episode_links).where(eq(episode_links.id, id)).returning({ id: episode_links.id });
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

  const since = (column: PgColumn, days: number) => gte(column, sql`now() - ${days} * interval '1 day'`);

  // Fruehere Aufrufe des Admin-Bereichs stehen noch in der Tabelle
  const publicViews = (days: number) =>
    and(since(analytics_page_views.created_at, days), notLike(analytics_page_views.page_path, '/admin%'));

  api.get('/analytics/stats', async (c) => {
    const days = intParam(c.req.query('days'), 7, 1, 3650);
    const [[views], totalEvents] = await Promise.all([
      db
        .select({ sessions: countDistinct(analytics_page_views.session_id), pageViews: count() })
        .from(analytics_page_views)
        .where(publicViews(days)),
      db.$count(analytics_events, since(analytics_events.created_at, days)),
    ]);
    return c.json({
      totalSessions: views.sessions,
      totalPageViews: views.pageViews,
      totalEvents,
      uniqueSessions: views.sessions,
    });
  });

  api.get('/analytics/popular-pages', async (c) => {
    const days = intParam(c.req.query('days'), 7, 1, 3650);
    const limit = intParam(c.req.query('limit'), 10, 1, 100);
    return c.json(
      await db
        .select({ page_path: analytics_page_views.page_path, view_count: count() })
        .from(analytics_page_views)
        .where(publicViews(days))
        .groupBy(analytics_page_views.page_path)
        .orderBy(desc(count()), asc(analytics_page_views.page_path))
        .limit(limit)
    );
  });

  api.get('/analytics/event-summary', async (c) => {
    const days = intParam(c.req.query('days'), 7, 1, 3650);
    return c.json(
      await db
        .select({ event_type: analytics_events.event_type, event_count: count() })
        .from(analytics_events)
        .where(since(analytics_events.created_at, days))
        .groupBy(analytics_events.event_type)
        .orderBy(desc(count()), asc(analytics_events.event_type))
    );
  });

  api.get('/analytics/recent-events', async (c) => {
    const limit = intParam(c.req.query('limit'), 20, 1, 100);
    const { id, event_type, event_data, created_at } = analytics_events;
    return c.json(
      await db
        .select({ id, event_type, event_data, created_at })
        .from(analytics_events)
        .orderBy(desc(created_at))
        .limit(limit)
    );
  });

  // --- Backup -----------------------------------------------------------------
  // Eine Tabelle pro Anfrage, damit die Backup-Seite den Fortschritt zeigen
  // kann. to_jsonb liefert Zeitstempel in voller Genauigkeit; die
  // Passwort-Hashes bleiben draussen.

  api.get('/backup/:table', async (c) => {
    const table = c.req.param('table');
    if (!isBackupTable(table)) fail(404, 'Unbekannte Tabelle.');
    const [{ rows }] = await db.execute<{ rows: unknown[] }>(sql`
      select coalesce(json_agg(to_jsonb(t) - 'password_hash' order by t.id), '[]'::json) as rows
      from ${schema[table]} t
    `);
    return c.json(rows);
  });

  // Sicherung einspielen (nur mit Admin-Session, nie mit Studio-Schluessel).
  // Alles oder nichts; danach sind alle Sitzungen beendet.
  api.post('/import', async (c) => {
    const body = await readBody(c);
    const backup = body.backup as { tables?: { admin_users?: { email?: unknown }[] } } | undefined;
    // Wer nicht in der Datei steht, koennte sich danach nicht mehr anmelden
    const own = c.get('admin').email.toLowerCase();
    const admins = backup?.tables?.admin_users;
    if (Array.isArray(admins) && !admins.some((a) => String(a?.email).toLowerCase() === own)) {
      fail(400, `Die Datei enthält deinen Admin (${own}) nicht. Danach könntest du dich nicht mehr anmelden.`);
    }
    try {
      return c.json({ counts: await importBackup(db, backup, { replace: body.replace === true }) });
    } catch (error) {
      // Datenbankfehler enthalten SQL und Werte - die bleiben auf dem Server
      const fromDatabase = dbError(error) !== error || (typeof error === 'object' && error !== null && 'code' in error);
      if (fromDatabase || !(error instanceof Error)) {
        fail(400, 'Die Datei passt nicht zur Datenbank. Es wurde nichts geändert.');
      }
      fail(400, error.message);
    }
  });

  return api;
}
