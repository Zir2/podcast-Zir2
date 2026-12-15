import { Hono } from 'hono';
import type postgres from 'postgres';
import type { Sql } from '../db.ts';
import { fail, readBody, requiredString, truncatedString, optionalInt, type AppEnv } from '../http.ts';

// Oeffentliche Endpunkte: Episoden lesen, Tracking schreiben.
// Entspricht dem, was frueher die RLS-Policies fuer "anon" erlaubt haben.
export function publicApi(sql: Sql) {
  const api = new Hono<AppEnv>();

  api.get('/episodes', async (c) => {
    const search = (c.req.query('search') ?? '').trim().slice(0, 200);
    if (!search) {
      return c.json(await sql`select * from episodes where not is_preview order by published_date desc`);
    }
    // % und _ im Suchbegriff woertlich nehmen, nicht als LIKE-Platzhalter
    const pattern = `%${search.replace(/[\\%_]/g, '\\$&')}%`;
    return c.json(
      await sql`
        select * from episodes
        where not is_preview and (title ilike ${pattern} or description ilike ${pattern})
        order by published_date desc
      `
    );
  });

  api.get('/episodes/latest', async (c) => {
    const [episode] = await sql`
      select e.*, exists (select 1 from episode_transcriptions t where t.episode_id = e.id) as has_transcript
      from episodes e where not e.is_preview order by e.published_date desc limit 1
    `;
    return c.json(episode ?? null);
  });

  api.get('/episodes/:number', async (c) => {
    const number = Number(c.req.param('number'));
    if (!Number.isInteger(number) || number < 0 || number > 1_000_000) fail(404, 'Episode nicht gefunden.');

    const [episode] = await sql`select * from episodes where episode = ${number} and not is_preview limit 1`;
    if (!episode) fail(404, 'Episode nicht gefunden.');

    const [[transcription], links] = await Promise.all([
      sql`select * from episode_transcriptions where episode_id = ${episode.id}`,
      sql`select * from episode_links where episode_id = ${episode.id} order by display_order, created_at`,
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
    await sql`
      insert into analytics_sessions (session_id, user_agent, screen_width, screen_height, referrer, consent_given)
      values (
        ${sessionId},
        ${(c.req.header('user-agent') ?? '').slice(0, 1000)},
        ${optionalInt(body, 'screen_width', 0, 100_000) ?? null},
        ${optionalInt(body, 'screen_height', 0, 100_000) ?? null},
        ${truncatedString(body, 'referrer', 2000) || 'direct'},
        true
      )
      on conflict (session_id) do update set last_activity = now()
    `;
    await sql`
      insert into analytics_page_views (session_id, page_path, page_title)
      values (${sessionId}, ${pagePath}, ${truncatedString(body, 'page_title', 500)})
    `;
    return c.body(null, 204);
  });

  api.post('/analytics/event', async (c) => {
    const body = await readBody(c);
    const sessionId = requiredString(body, 'session_id', { max: 100 });
    const eventType = requiredString(body, 'event_type', { max: 100 });

    const data = body.event_data ?? null;
    if (data !== null && (typeof data !== 'object' || Array.isArray(data))) fail(400, 'event_data muss ein Objekt sein.');
    if (data !== null && JSON.stringify(data).length > 4000) fail(413, 'event_data ist zu gross.');

    await sql`update analytics_sessions set last_activity = now() where session_id = ${sessionId}`;
    // sql.json statt JSON.stringify: Ein selbst serialisierter Wert wuerde als
    // JSON-String gespeichert, nicht als Objekt.
    await sql`
      insert into analytics_events (session_id, event_type, event_data)
      values (${sessionId}, ${eventType}, ${data === null ? null : sql.json(data as postgres.JSONValue)})
    `;
    return c.body(null, 204);
  });

  return api;
}
