import { Hono } from 'hono';
import { and, asc, desc, eq, getTableColumns, ilike, or, sql } from 'drizzle-orm';
import type { Db } from '../db.ts';
import {
  analytics_events,
  analytics_page_views,
  analytics_sessions,
  episode_links,
  episode_transcriptions,
  episodes,
} from '../schema.ts';
import { fail, readBody, requiredString, truncatedString, optionalInt, type AppEnv } from '../http.ts';

// Oeffentliche Endpunkte: Episoden lesen, Tracking schreiben.
// Entspricht dem, was frueher die RLS-Policies fuer "anon" erlaubt haben.
export function publicApi(db: Db) {
  const api = new Hono<AppEnv>();
  const published = eq(episodes.is_preview, false);

  api.get('/episodes', async (c) => {
    const search = (c.req.query('search') ?? '').trim().slice(0, 200);
    // % und _ im Suchbegriff woertlich nehmen, nicht als LIKE-Platzhalter
    const pattern = `%${search.replace(/[\\%_]/g, '\\$&')}%`;
    const matches = search ? or(ilike(episodes.title, pattern), ilike(episodes.description, pattern)) : undefined;
    return c.json(await db.select().from(episodes).where(and(published, matches)).orderBy(desc(episodes.published_date)));
  });

  api.get('/episodes/latest', async (c) => {
    const [episode] = await db
      .select({
        ...getTableColumns(episodes),
        // Tabellennamen ausgeschrieben: In der Feldliste laesst Drizzle sie sonst weg.
        has_transcript: sql<boolean>`exists (select 1 from episode_transcriptions t where t.episode_id = episodes.id)`,
      })
      .from(episodes)
      .where(published)
      .orderBy(desc(episodes.published_date))
      .limit(1);
    return c.json(episode ?? null);
  });

  api.get('/episodes/:number', async (c) => {
    const number = Number(c.req.param('number'));
    if (!Number.isInteger(number) || number < 0 || number > 1_000_000) fail(404, 'Episode nicht gefunden.');

    const [episode] = await db.select().from(episodes).where(and(eq(episodes.episode, number), published)).limit(1);
    if (!episode) fail(404, 'Episode nicht gefunden.');

    const [[transcription], links] = await Promise.all([
      db.select().from(episode_transcriptions).where(eq(episode_transcriptions.episode_id, episode.id)),
      db
        .select()
        .from(episode_links)
        .where(eq(episode_links.episode_id, episode.id))
        .orderBy(asc(episode_links.display_order), asc(episode_links.created_at)),
    ]);
    return c.json({ ...episode, transcription: transcription ?? null, links });
  });

  // -------------------------------------------------------------------------
  // Tracking. Der Browser schickt nur, wenn der Cookie-Consent erteilt ist.
  // -------------------------------------------------------------------------

  api.post('/analytics/page-view', async (c) => {
    const body = await readBody(c);
    const sessionId = requiredString(body, 'session_id', { max: 100 });
    const pagePath = requiredString(body, 'page_path', { max: 500 });

    // Session anlegen bzw. nur die letzte Aktivitaet nachziehen - Referrer
    // und Bildschirmgroesse bleiben die vom ersten Aufruf.
    await db
      .insert(analytics_sessions)
      .values({
        session_id: sessionId,
        user_agent: (c.req.header('user-agent') ?? '').slice(0, 1000),
        screen_width: optionalInt(body, 'screen_width', 0, 100_000) ?? null,
        screen_height: optionalInt(body, 'screen_height', 0, 100_000) ?? null,
        referrer: truncatedString(body, 'referrer', 2000) || 'direct',
        consent_given: true,
      })
      .onConflictDoUpdate({ target: analytics_sessions.session_id, set: { last_activity: sql`now()` } });
    await db.insert(analytics_page_views).values({
      session_id: sessionId,
      page_path: pagePath,
      page_title: truncatedString(body, 'page_title', 500),
    });
    return c.body(null, 204);
  });

  api.post('/analytics/event', async (c) => {
    const body = await readBody(c);
    const sessionId = requiredString(body, 'session_id', { max: 100 });
    const eventType = requiredString(body, 'event_type', { max: 100 });

    const data = body.event_data ?? null;
    if (data !== null && (typeof data !== 'object' || Array.isArray(data))) fail(400, 'event_data muss ein Objekt sein.');
    if (data !== null && JSON.stringify(data).length > 4000) fail(413, 'event_data ist zu gross.');

    await db.update(analytics_sessions).set({ last_activity: sql`now()` }).where(eq(analytics_sessions.session_id, sessionId));
    await db.insert(analytics_events).values({ session_id: sessionId, event_type: eventType, event_data: data });
    return c.body(null, 204);
  });

  return api;
}
