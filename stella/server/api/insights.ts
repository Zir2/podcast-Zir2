import type { Context, Hono } from 'hono';
import type { Sql } from '../../../server/db.ts';
import { fail, readBody, uuid, type Body } from '../../../server/http.ts';
import { INSIGHT_METRICS, type InsightSnapshot } from '../../shared/ai.ts';
import { audit, type StellaEnv } from '../auth.ts';
import { nullableDate, nullableUuid, text } from '../validate.ts';
import { loadChannel } from './planning.ts';
import { loadProject } from './projects.ts';

type Ctx = Context<StellaEnv>;
const COLS = 'id, project_id, channel_id, measured_on, followers, views, likes, comments, shares, note, created_at, updated_at';

async function project(sql: Sql, c: Ctx) {
  // Insights gehoeren nicht zur Medien-/Posting-Flaeche eines Projektschluessels (Spec 2).
  if (c.get('scopeProjectId')) fail(403, 'Dieser Projektschlüssel darf Insights nicht nutzen.');
  return loadProject(sql, c.get('user').id, null, c.req.param('pid') ?? '');
}

function metric(body: Body, key: string): number | null {
  const v = body[key];
  if (v === undefined || v === null || v === '') return null;
  const n = typeof v === 'string' ? Number(v.replace(/[.\s]/g, '')) : v;
  if (typeof n !== 'number' || !Number.isInteger(n) || n < 0 || n > 2_000_000_000) fail(400, `Feld "${key}" muss eine ganze Zahl ab 0 sein.`);
  return n;
}

// Insights von Hand (Spec 1: keine Plattform-Anbindung). Ein Stand je Kanal und Tag;
// erneutes Eintragen am selben Tag ueberschreibt.
export function registerInsights(api: Hono<StellaEnv>, sql: Sql) {
  api.get('/:pid/insights', async (c) => {
    const p = await project(sql, c);
    const rows = await sql<InsightSnapshot[]>`
      select ${sql.unsafe(COLS)} from insight_snapshots where project_id = ${p.id}
      order by measured_on desc, created_at desc limit 2000
    `;
    return c.json({ insights: rows });
  });

  api.post('/:pid/insights', async (c) => {
    const p = await project(sql, c);
    const body = await readBody(c);
    const channelId = nullableUuid(body, 'channel_id');
    if (!channelId) fail(400, 'Bitte einen Kanal wählen.');
    const ch = await loadChannel(sql, p.id, channelId);
    const day = nullableDate(body, 'measured_on');
    if (!day) fail(400, 'Bitte ein Datum angeben.');
    const values = Object.fromEntries(INSIGHT_METRICS.map((m) => [m, metric(body, m)])) as Record<(typeof INSIGHT_METRICS)[number], number | null>;
    if (INSIGHT_METRICS.every((m) => values[m] === null)) fail(400, 'Bitte mindestens eine Zahl eintragen.');
    const note = (text(body, 'note', 2000) ?? '').trim();
    const [row] = await sql<InsightSnapshot[]>`
      insert into insight_snapshots (project_id, channel_id, measured_on, followers, views, likes, comments, shares, note)
      values (${p.id}, ${ch.id}, ${day}, ${values.followers}, ${values.views}, ${values.likes}, ${values.comments}, ${values.shares}, ${note})
      on conflict (channel_id, measured_on) where channel_id is not null do update set
        followers = excluded.followers, views = excluded.views, likes = excluded.likes,
        comments = excluded.comments, shares = excluded.shares, note = excluded.note, updated_at = now()
      returning ${sql.unsafe(COLS)}, (xmax <> 0) as replaced
    `;
    const { replaced, ...snapshot } = row as InsightSnapshot & { replaced: boolean };
    await audit(sql, c.get('user'), c.get('via'), replaced ? 'update' : 'create', 'insight', snapshot.id, { channel_id: ch.id, measured_on: day });
    return c.json({ insight: snapshot, replaced }, replaced ? 200 : 201);
  });

  api.delete('/:pid/insights/:id', async (c) => {
    const p = await project(sql, c);
    const rows = await sql<{ id: string }[]>`
      delete from insight_snapshots where id = ${uuid(c.req.param('id'), 'Eintrags-ID')} and project_id = ${p.id} returning id
    `;
    if (!rows.length) fail(404, 'Eintrag nicht gefunden.');
    await audit(sql, c.get('user'), c.get('via'), 'delete', 'insight', rows[0].id);
    return c.json({ ok: true });
  });
}
