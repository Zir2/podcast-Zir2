import type { Context, Hono } from 'hono';
import type { Sql } from '../../../server/db.ts';
import { fail, readBody, uuid, type Body } from '../../../server/http.ts';
import {
  CAMPAIGN_STATUSES,
  PLATFORMS,
  POST_STATUSES,
  PROFILE_KINDS,
  PROFILE_SPECS,
  type Campaign,
  type Channel,
  type Platform,
  type Post,
  type ProfileKind,
} from '../../shared/planning.ts';
import { audit, type StellaEnv } from '../auth.ts';
import { httpUrlOrEmpty, nullableDate, nullableTimestamp, nullableUuid, oneOf, text } from '../validate.ts';
import { loadProject } from './projects.ts';

const CHANNEL_COLS = 'id, project_id, platform, name, handle, url, status, created_at';
const CAMPAIGN_COLS = 'id, project_id, name, goal, description, status, starts_on, ends_on, external_ref, created_at, updated_at';
const POST_COLS =
  'id, project_id, campaign_id, target_channel, channel_id, title, body, hashtags, status, scheduled_at, external_ref, created_at, updated_at';

type Ctx = Context<StellaEnv>;

async function project(sql: Sql, c: Ctx) {
  return loadProject(sql, c.get('user').id, c.get('scopeProjectId'), c.req.param('pid') ?? '');
}

// Ein Projektschluessel darf nur die Medien-/Posting-Flaeche (Spec 2):
// Medien, Kampagnen, Captions, Beitraege + Posting-Log, Kanaele nur lesen.
function ownerOnly(c: Ctx, what: string, verb = 'ändern') {
  if (c.get('scopeProjectId')) fail(403, `Dieser Projektschlüssel darf ${what} nicht ${verb}.`);
}

// Planung unter /api/projects/:pid/... - Profile, Kanaele, Kampagnen, Beitraege.
export function registerPlanning(api: Hono<StellaEnv>, sql: Sql) {
  // --- Profile ---------------------------------------------------------------
  api.get('/:pid/profiles/:kind', async (c) => {
    ownerOnly(c, 'Profile', 'lesen');
    const p = await project(sql, c);
    const spec = profileSpec(c.req.param('kind'), p.type);
    const cols = spec.fields.map((f) => f.key).join(', ');
    const [row] = await sql.unsafe(`select ${cols}, updated_at from ${spec.table} where project_id = $1`, [p.id]);
    const empty = Object.fromEntries(spec.fields.map((f) => [f.key, '']));
    return c.json({ profile: row ?? { ...empty, updated_at: null } });
  });

  api.put('/:pid/profiles/:kind', async (c) => {
    ownerOnly(c, 'Profile');
    const p = await project(sql, c);
    const spec = profileSpec(c.req.param('kind'), p.type);
    const body = await readBody(c);
    const values = spec.fields.map((f) => text(body, f.key, 8000) ?? '');
    const cols = spec.fields.map((f) => f.key);
    // Spalten- und Tabellennamen kommen ausschliesslich aus PROFILE_SPECS, Werte als Parameter.
    const [row] = await sql.unsafe(
      `insert into ${spec.table} (project_id, ${cols.join(', ')}) values ($1, ${cols.map((_, i) => `$${i + 2}`).join(', ')})
       on conflict (project_id) do update set ${cols.map((col) => `${col} = excluded.${col}`).join(', ')}, updated_at = now()
       returning ${cols.join(', ')}, updated_at`,
      [p.id, ...values]
    );
    await audit(sql, c.get('user'), c.get('via'), 'update', spec.table, p.id);
    return c.json({ profile: row });
  });

  // --- Kanaele ---------------------------------------------------------------
  api.get('/:pid/channels', async (c) => {
    const p = await project(sql, c);
    const rows = await sql<Channel[]>`select ${sql.unsafe(CHANNEL_COLS)} from channels where project_id = ${p.id} order by created_at, id`;
    return c.json({ channels: rows });
  });

  api.post('/:pid/channels', async (c) => {
    ownerOnly(c, 'Kanäle');
    const p = await project(sql, c);
    const body = await readBody(c);
    const platform = oneOf(body, 'platform', PLATFORMS) as Platform;
    if (!platform) fail(400, 'Bitte eine Plattform wählen.');
    const name = (text(body, 'name', 120) ?? '').trim();
    if (!name) fail(400, 'Bitte einen Namen eingeben, z. B. den Kontonamen.');
    const [row] = await sql<Channel[]>`
      insert into channels (project_id, platform, name, handle, url)
      values (${p.id}, ${platform}, ${name}, ${(text(body, 'handle', 200) ?? '').trim()}, ${httpUrlOrEmpty(body, 'url') ?? ''})
      returning ${sql.unsafe(CHANNEL_COLS)}
    `;
    await audit(sql, c.get('user'), c.get('via'), 'create', 'channel', row.id, { platform, name });
    return c.json({ channel: row }, 201);
  });

  api.patch('/:pid/channels/:id', async (c) => {
    ownerOnly(c, 'Kanäle');
    const p = await project(sql, c);
    const ch = await loadChannel(sql, p.id, c.req.param('id'));
    const body = await readBody(c);
    if (body.platform !== undefined && body.platform !== ch.platform) {
      fail(409, 'Die Plattform eines Kanals lässt sich nicht ändern. Lege dafür einen neuen Kanal an.');
    }
    const name = text(body, 'name', 120)?.trim();
    if (name === '') fail(400, 'Der Name darf nicht leer sein.');
    const [row] = await sql<Channel[]>`
      update channels set
        name = ${name ?? ch.name},
        handle = ${text(body, 'handle', 200)?.trim() ?? ch.handle},
        url = ${httpUrlOrEmpty(body, 'url') ?? ch.url}
      where id = ${ch.id}
      returning ${sql.unsafe(CHANNEL_COLS)}
    `;
    await audit(sql, c.get('user'), c.get('via'), 'update', 'channel', ch.id);
    return c.json({ channel: row });
  });

  api.delete('/:pid/channels/:id', async (c) => {
    ownerOnly(c, 'Kanäle');
    const p = await project(sql, c);
    const ch = await loadChannel(sql, p.id, c.req.param('id'));
    await sql`delete from channels where id = ${ch.id}`;
    await audit(sql, c.get('user'), c.get('via'), 'delete', 'channel', ch.id, { name: ch.name, platform: ch.platform });
    return c.json({ ok: true });
  });

  // --- Kampagnen -------------------------------------------------------------
  api.get('/:pid/campaigns', async (c) => {
    const p = await project(sql, c);
    const rows = await sql<Campaign[]>`
      select ${sql.unsafe(CAMPAIGN_COLS.split(', ').map((col) => `k.${col}`).join(', '))},
             (select count(*)::int from posts x where x.campaign_id = k.id) as post_count,
             (select count(*)::int from assets x where x.campaign_id = k.id) as asset_count
      from campaigns k where k.project_id = ${p.id}
        and (${c.req.query('external_ref') ?? null}::text is null or k.external_ref = ${c.req.query('external_ref') ?? null})
      order by coalesce(k.starts_on, k.created_at::date) desc, k.created_at desc
    `;
    return c.json({ campaigns: rows });
  });

  api.get('/:pid/campaigns/:id', async (c) => {
    const p = await project(sql, c);
    const k = await loadCampaign(sql, p.id, c.req.param('id'));
    const [{ n }] = await sql<{ n: number }[]>`select count(*)::int as n from assets where campaign_id = ${k.id}`;
    return c.json({ campaign: { ...k, asset_count: n } });
  });

  api.post('/:pid/campaigns', async (c) => {
    const p = await project(sql, c);
    const body = await readBody(c);
    const name = (text(body, 'name', 200) ?? '').trim();
    if (!name) fail(400, 'Bitte einen Namen für die Kampagne eingeben.');
    const startsOn = nullableDate(body, 'starts_on') ?? null;
    const endsOn = nullableDate(body, 'ends_on') ?? null;
    checkRange(startsOn, endsOn);
    const [row] = await sql<Campaign[]>`
      insert into campaigns (project_id, name, goal, description, status, starts_on, ends_on, external_ref)
      values (${p.id}, ${name}, ${text(body, 'goal', 2000) ?? ''}, ${text(body, 'description', 8000) ?? ''},
              ${oneOf(body, 'status', CAMPAIGN_STATUSES) ?? 'planned'}, ${startsOn}, ${endsOn},
              ${text(body, 'external_ref', 200) || null})
      returning ${sql.unsafe(CAMPAIGN_COLS)}
    `;
    await audit(sql, c.get('user'), c.get('via'), 'create', 'campaign', row.id, { name });
    return c.json({ campaign: row }, 201);
  });

  api.patch('/:pid/campaigns/:id', async (c) => {
    const p = await project(sql, c);
    const k = await loadCampaign(sql, p.id, c.req.param('id'));
    const body = await readBody(c);
    const name = text(body, 'name', 200)?.trim();
    if (name === '') fail(400, 'Der Name darf nicht leer sein.');
    const startsOn = nullableDate(body, 'starts_on');
    const endsOn = nullableDate(body, 'ends_on');
    const s = startsOn === undefined ? k.starts_on : startsOn;
    const e = endsOn === undefined ? k.ends_on : endsOn;
    checkRange(s, e);
    const [row] = await sql<Campaign[]>`
      update campaigns set
        name = ${name ?? k.name},
        goal = ${text(body, 'goal', 2000) ?? k.goal},
        description = ${text(body, 'description', 8000) ?? k.description},
        status = ${oneOf(body, 'status', CAMPAIGN_STATUSES) ?? k.status},
        starts_on = ${s}, ends_on = ${e}, updated_at = now()
      where id = ${k.id}
      returning ${sql.unsafe(CAMPAIGN_COLS)}
    `;
    await audit(sql, c.get('user'), c.get('via'), 'update', 'campaign', k.id);
    return c.json({ campaign: row });
  });

  api.delete('/:pid/campaigns/:id', async (c) => {
    ownerOnly(c, 'Kampagnen');
    const p = await project(sql, c);
    const k = await loadCampaign(sql, p.id, c.req.param('id'));
    // Spec 4.3: die Kampagne ist Teil des Varianten-Schluessels - erst aufraeumen.
    const [{ n }] = await sql<{ n: number }[]>`select count(*)::int as n from assets where campaign_id = ${k.id}`;
    if (n > 0) {
      fail(409, `An dieser Kampagne hängen noch ${n === 1 ? 'ein Medium' : `${n} Medien`}. Räume sie zuerst in der Mediathek auf (andere Kampagne zuweisen oder löschen).`);
    }
    await sql`delete from campaigns where id = ${k.id}`;
    await audit(sql, c.get('user'), c.get('via'), 'delete', 'campaign', k.id, { name: k.name });
    return c.json({ ok: true });
  });

  // --- Beitraege -------------------------------------------------------------
  api.get('/:pid/posts', async (c) => {
    const p = await project(sql, c);
    const q = c.req.query();
    const campaign = q.campaign_id ? uuid(q.campaign_id, 'Kampagnen-ID') : null;
    const channel = q.channel_id ? uuid(q.channel_id, 'Kanal-ID') : null;
    const from = q.from && !Number.isNaN(Date.parse(q.from)) ? new Date(q.from).toISOString() : null;
    const to = q.to && !Number.isNaN(Date.parse(q.to)) ? new Date(q.to).toISOString() : null;
    const rows = await sql<Post[]>`
      select ${sql.unsafe(POST_COLS)} from posts
      where project_id = ${p.id}
        and (${campaign}::uuid is null or campaign_id = ${campaign})
        and (${channel}::uuid is null or channel_id = ${channel})
        and (${from}::timestamptz is null or scheduled_at >= ${from})
        and (${to}::timestamptz is null or scheduled_at < ${to})
        and (${q.external_ref ?? null}::text is null or external_ref = ${q.external_ref ?? null})
      order by scheduled_at nulls last, created_at
      limit 2000
    `;
    return c.json({ posts: rows });
  });

  api.get('/:pid/posts/:id', async (c) => {
    const p = await project(sql, c);
    return c.json({ post: await loadPost(sql, p.id, c.req.param('id')) });
  });

  api.post('/:pid/posts', async (c) => {
    const p = await project(sql, c);
    const body = await readBody(c);
    const fields = await postFields(sql, p.id, body, null);
    const [row] = await sql<Post[]>`
      insert into posts (project_id, campaign_id, target_channel, channel_id, title, body, hashtags, status, scheduled_at, external_ref)
      values (${p.id}, ${fields.campaign_id}, ${fields.target_channel}, ${fields.channel_id}, ${fields.title}, ${fields.body},
              ${fields.hashtags}, ${fields.status}, ${fields.scheduled_at}, ${text(body, 'external_ref', 200) || null})
      returning ${sql.unsafe(POST_COLS)}
    `;
    await audit(sql, c.get('user'), c.get('via'), 'create', 'post', row.id);
    return c.json({ post: row }, 201);
  });

  api.patch('/:pid/posts/:id', async (c) => {
    const p = await project(sql, c);
    const current = await loadPost(sql, p.id, c.req.param('id'));
    const body = await readBody(c);
    const fields = await postFields(sql, p.id, body, current);
    const [row] = await sql<Post[]>`
      update posts set
        campaign_id = ${fields.campaign_id}, target_channel = ${fields.target_channel}, channel_id = ${fields.channel_id},
        title = ${fields.title}, body = ${fields.body}, hashtags = ${fields.hashtags}, status = ${fields.status},
        scheduled_at = ${fields.scheduled_at}, updated_at = now()
      where id = ${current.id}
      returning ${sql.unsafe(POST_COLS)}
    `;
    await audit(sql, c.get('user'), c.get('via'), 'update', 'post', current.id, current.status !== row.status ? { status: row.status } : undefined);
    return c.json({ post: row });
  });

  api.delete('/:pid/posts/:id', async (c) => {
    ownerOnly(c, 'Beiträge');
    const p = await project(sql, c);
    const post = await loadPost(sql, p.id, c.req.param('id'));
    await postDeleteGuard(sql, post);
    await sql`delete from posts where id = ${post.id}`;
    await audit(sql, c.get('user'), c.get('via'), 'delete', 'post', post.id, { title: post.title });
    return c.json({ ok: true });
  });
}

// --- Hilfen -------------------------------------------------------------------

function profileSpec(rawKind: string | undefined, type: string) {
  if (!rawKind || !(PROFILE_KINDS as readonly string[]).includes(rawKind)) fail(404, 'Unbekanntes Profil.');
  const spec = PROFILE_SPECS[rawKind as ProfileKind];
  if (spec.type !== type) {
    fail(409, spec.type === 'avatar' ? 'Persona und Visual-DNA gibt es nur bei Avatar-Projekten.' : 'Marke und Markenbild gibt es nur bei Marken-Projekten.');
  }
  return spec;
}

function checkRange(start: string | null, end: string | null) {
  if (start && end && end < start) fail(400, 'Das Ende liegt vor dem Start.');
}

export async function loadChannel(sql: Sql, projectId: string, rawId: string | undefined): Promise<Channel> {
  const [row] = await sql<Channel[]>`select ${sql.unsafe(CHANNEL_COLS)} from channels where id = ${uuid(rawId, 'Kanal-ID')} and project_id = ${projectId}`;
  if (!row) fail(404, 'Kanal nicht gefunden.');
  return row;
}

export async function loadCampaign(sql: Sql, projectId: string, rawId: string | undefined): Promise<Campaign> {
  const [row] = await sql<Campaign[]>`select ${sql.unsafe(CAMPAIGN_COLS)} from campaigns where id = ${uuid(rawId, 'Kampagnen-ID')} and project_id = ${projectId}`;
  if (!row) fail(404, 'Kampagne nicht gefunden.');
  return row;
}

export async function loadPost(sql: Sql, projectId: string, rawId: string | undefined): Promise<Post> {
  const [row] = await sql<Post[]>`select ${sql.unsafe(POST_COLS)} from posts where id = ${uuid(rawId, 'Beitrags-ID')} and project_id = ${projectId}`;
  if (!row) fail(404, 'Beitrag nicht gefunden.');
  return row;
}

// Spec 4.3: Was wirklich gepostet wurde, verschwindet nicht nebenbei.
export async function postDeleteGuard(sql: Sql, post: Post): Promise<void> {
  const [{ n }] = await sql<{ n: number }[]>`select count(*)::int as n from post_publications where post_id = ${post.id}`;
  if (n > 0) {
    fail(409, 'Dieser Beitrag steht im Posting-Log. Entferne zuerst die Einträge unter „Schon gepostet“.');
  }
  if (post.status === 'published') {
    fail(409, 'Ein veröffentlichter Beitrag lässt sich nicht löschen. Setze ihn zuerst auf „Freigegeben“ oder „Entwurf“ zurück.');
  }
}

async function postFields(sql: Sql, projectId: string, body: Body, current: Post | null) {
  const campaignId = nullableUuid(body, 'campaign_id');
  const channelId = nullableUuid(body, 'channel_id');
  const target = oneOf(body, 'target_channel', PLATFORMS, true);
  const resolved = {
    campaign_id: campaignId === undefined ? current?.campaign_id ?? null : campaignId,
    channel_id: channelId === undefined ? current?.channel_id ?? null : channelId,
    target_channel: (target === undefined ? current?.target_channel ?? null : target) as Platform | null,
    title: text(body, 'title', 300) ?? current?.title ?? '',
    body: text(body, 'body', 20000) ?? current?.body ?? '',
    hashtags: text(body, 'hashtags', 2000) ?? current?.hashtags ?? '',
    status: oneOf(body, 'status', POST_STATUSES) ?? current?.status ?? 'draft',
    scheduled_at: (() => {
      const v = nullableTimestamp(body, 'scheduled_at');
      return v === undefined ? current?.scheduled_at ?? null : v;
    })(),
  };
  if (resolved.campaign_id) await loadCampaign(sql, projectId, resolved.campaign_id);
  if (resolved.channel_id) {
    const ch = await loadChannel(sql, projectId, resolved.channel_id);
    // Der geplante Kanal bestimmt die Plattform; eine abweichende Absicht waere ein Widerspruch.
    if (target && target !== ch.platform) fail(400, 'Kanal und Plattform passen nicht zusammen.');
    resolved.target_channel = ch.platform;
  }
  return resolved;
}
