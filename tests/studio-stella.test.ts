/**
 * Etappe 4: API-Schlüssel in Stella + Übergabe aus dem Studio an Stella.
 * Das Studio spricht über fetchFn mit einer echten Stella-App im selben Prozess
 * (eigene Datenbanken, danach gelöscht). Ohne Postgres übersprungen.
 */
import { resolve } from 'node:path';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../server/app.ts';
import { hashPassword } from '../server/auth.ts';
import { createDb, type Sql } from '../server/db.ts';
import { migrate } from '../server/migrate.ts';
import { createStellaApp } from '../stella/server/app.ts';
import { issueToken } from '../stella/server/auth.ts';
import { migrate as migrateStella } from '../stella/server/migrate.ts';
import { buildStellaAsset, buildStellaPost, clipLengthSeconds, matchStellaChannel } from '../shared/studioStella.ts';

describe('Studio → Stella: Abbildung ohne Netz', () => {
  it('Clip-Länge aus den Zeiten, sonst keine Variante', () => {
    expect(clipLengthSeconds({ start_ms: 1000, end_ms: 31400 })).toBe(30);
    expect(clipLengthSeconds({ start_ms: null, end_ms: 5000 })).toBeNull();
    const clip = { id: 'ABCDEF12-0000-0000-0000-000000000000', video_url: 'https://x.test/v', start_ms: 0, end_ms: 45000, headline: 'Kopf', hook: null };
    expect(buildStellaAsset(clip, 'k', 'Cap')).toMatchObject({ creative: 'clip-abcdef12', length_s: 45, locale: 'de', caption: 'Cap', title: 'Kopf' });
    expect(buildStellaAsset({ ...clip, end_ms: null }, 'k', '')).not.toHaveProperty('creative');
  });

  it('Beitrag: Kanal wenn vorhanden, sonst Plattform-Absicht; YouTube Shorts → youtube', () => {
    const post = { id: 'p1', platform: 'youtube_shorts' as const, hook: 'Hook', body: 'Text', hashtags: '#ki', scheduled_date: '2027-02-09', status: 'geplant' as const };
    const noChannel = buildStellaPost({ post, campaignId: 'k', channel: null });
    expect(noChannel).toMatchObject({ target_channel: 'youtube', status: 'scheduled', external_ref: 'zir-post:p1' });
    expect(noChannel.scheduled_at).toBe('2027-02-09T09:00:00.000Z');
    const ch = matchStellaChannel('youtube_shorts', [{ id: 'b', platform: 'youtube', name: 'B', created_at: '2' }, { id: 'a', platform: 'youtube', name: 'A', created_at: '1' }]);
    expect(ch?.id).toBe('a');
    expect(buildStellaPost({ post, campaignId: 'k', channel: ch })).toMatchObject({ channel_id: 'a' });
  });
});

const BASE_URL = process.env.TEST_DATABASE_URL ?? 'postgres://zir:zir@localhost:54329/zir';
const WEB_DB = 'zir_stella_handoff_test';
const STELLA_DB = 'stella_handoff_test';

let available = false;
try {
  const probe = postgres(BASE_URL, { max: 1, connect_timeout: 2, onnotice: () => {} });
  await probe`select 1`;
  for (const db of [WEB_DB, STELLA_DB]) {
    await probe.unsafe(`drop database if exists ${db} with (force)`);
    await probe.unsafe(`create database ${db}`);
  }
  await probe.end();
  available = true;
} catch (e) {
  console.warn(`Stella-Übergabetest übersprungen: kein Postgres (${(e as Error).message}).`);
}

const dbUrl = (name: string) => {
  const u = new URL(BASE_URL);
  u.pathname = `/${name}`;
  return u.toString();
};

const STELLA = 'https://stella.test.invalid';
const PATRICK = 'patrick@test.invalid';

let web: Sql;
let st: Sql;
let stellaApp: ReturnType<typeof createStellaApp>;
let studio: ReturnType<typeof createApp>;
let studioOff: ReturnType<typeof createApp>;
let cookie = '';
let stellaCookie = '';
let token = '';
let pid = '';
let otherPid = '';
let stellaCalls: string[] = [];

// Leitet Aufrufe an STELLA an die echte Stella-App weiter.
const fetchFn = (async (input: string | URL, init?: RequestInit) => {
  const url = String(input);
  if (url.startsWith(STELLA)) {
    stellaCalls.push(`${init?.method ?? 'GET'} ${url.slice(STELLA.length)}`);
    return stellaApp.request(`http://stella.local${url.slice(STELLA.length)}`, init);
  }
  return new Response('not found', { status: 404 });
}) as typeof fetch;

async function call(app: ReturnType<typeof createApp>, method: string, path: string, body?: unknown) {
  const res = await app.request(`http://localhost${path}`, {
    method,
    headers: { Cookie: cookie, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, json: (text ? JSON.parse(text) : {}) as Record<string, any>, text };
}

async function stella(path: string, opts: { method?: string; body?: unknown; bearer?: string; session?: boolean } = {}) {
  const headers: Record<string, string> = {};
  if (opts.bearer) headers.Authorization = `Bearer ${opts.bearer}`;
  if (opts.session) headers.Cookie = stellaCookie;
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await stellaApp.request(`http://stella.local/api${path}`, {
    method: opts.method ?? 'GET', headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, json: (text ? JSON.parse(text) : {}) as Record<string, any> };
}

type Row = { id: string };
let topicId = '';
const postIds: Record<string, string> = {};

describe.skipIf(!available)('Stella-Schlüssel und Übergabe aus dem Studio', () => {
  beforeAll(async () => {
    // Stella
    st = createDb(dbUrl(STELLA_DB));
    await migrateStella(st, () => {}, resolve('stella/db/migrations'));
    const [owner] = await st<{ id: string; email: string }[]>`
      insert into users (email, password_hash) values ('owner@test.invalid', ${await hashPassword('ein-langes-passwort')}) returning id, email`;
    stellaApp = createStellaApp({ sql: st, staticDir: null, log: () => {} });
    const login = await stellaApp.request('http://stella.local/api/auth/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'owner@test.invalid', password: 'ein-langes-passwort' }),
    });
    stellaCookie = (login.headers.get('set-cookie') ?? '').split(';')[0];
    pid = (await stella('/projects', { method: 'POST', body: { name: 'Zukunft ist relativ', type: 'brand' }, session: true })).json.project.id;
    otherPid = (await stella('/projects', { method: 'POST', body: { name: 'Anderes', type: 'brand' }, session: true })).json.project.id;
    await stella(`/projects/${pid}/channels`, { method: 'POST', body: { platform: 'tiktok', name: 'ZiR TikTok' }, session: true });
    token = (await issueToken(st, owner.id, 'Studio', pid)).token;

    // Webseite / Studio
    web = createDb(dbUrl(WEB_DB));
    await migrate(web, () => {});
    await web`insert into admin_users (email, password_hash) values (${PATRICK}, ${await hashPassword('ein-sehr-langes-passwort')})`;
    const base = { sql: web, staticDir: null, runRssSync: async () => {}, log: () => {} };
    studio = createApp({ ...base, studio: { fetchFn, env: { STELLA_URL: `${STELLA}/`, STELLA_API_KEY: token } } });
    studioOff = createApp({ ...base, studio: { fetchFn, env: {} } });
    const wl = await studio.request('http://localhost/api/auth/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: PATRICK, password: 'ein-sehr-langes-passwort' }),
    });
    cookie = (wl.headers.get('set-cookie') ?? '').split(';')[0];

    [{ id: topicId }] = await web<Row[]>`
      insert into studio_topics (title, episode_number, publish_date) values ('Robotaxi statt Führerschein?', 36, '2027-02-09') returning id`;
    const [timed] = await web<Row[]>`
      insert into studio_clips (topic_id, headline, start_ms, end_ms, video_url)
      values (${topicId}, 'Clip mit Zeiten', 10000, 40000, 'https://drive.google.com/file/d/1AAAAAAAAAAAAAAA/view') returning id`;
    const [untimed] = await web<Row[]>`
      insert into studio_clips (topic_id, headline, video_url)
      values (${topicId}, 'Clip ohne Zeiten', 'https://drive.google.com/file/d/1BBBBBBBBBBBBBBB/view') returning id`;
    const rows: [string, string, string | null][] = [
      ['tiktok', 'TikTok-Hook', timed.id],
      ['instagram', 'Reel-Hook', timed.id],
      ['linkedin', 'These', untimed.id],
    ];
    for (const [platform, hook, clipId] of rows) {
      const [r] = await web<Row[]>`
        insert into studio_social_posts (topic_id, clip_id, platform, hook, body, hashtags, scheduled_date)
        values (${topicId}, ${clipId}, ${platform}, ${hook}, 'Text zur Folge', '#KI', '2027-02-09') returning id`;
      postIds[platform] = r.id;
    }
  });

  afterAll(async () => {
    await web?.end({ timeout: 5 });
    await st?.end({ timeout: 5 });
    const admin = postgres(BASE_URL, { max: 1, onnotice: () => {} });
    for (const db of [WEB_DB, STELLA_DB]) await admin.unsafe(`drop database if exists ${db} with (force)`);
    await admin.end();
  });

  it('Projektschlüssel: nur gehasht, nur sein Projekt, nur Medien-/Posting-Fläche', async () => {
    const [{ n }] = await st<{ n: number }[]>`select count(*)::int as n from api_tokens where token_hash = ${token}`;
    expect(n).toBe(0);
    expect((await stella('/projects', { bearer: token })).json.projects.map((p: Row) => p.id)).toEqual([pid]);
    expect((await stella(`/projects/${otherPid}/campaigns`, { bearer: token })).status).toBe(403);
    expect((await stella(`/projects/${pid}/profiles/brand-profile`, { bearer: token })).status).toBe(403);
    expect((await stella(`/projects/${pid}/channels`, { method: 'POST', body: { platform: 'x', name: 'X' }, bearer: token })).status).toBe(403);
    expect((await stella(`/projects/${pid}`, { method: 'PATCH', body: { name: 'neu' }, bearer: token })).status).toBe(403);
    expect((await stella('/tokens', { bearer: token })).status).toBe(403);
    expect((await stella('/projects', { bearer: 'stella_falsch' })).status).toBe(401);
    // erlaubt: Kanäle lesen, Kampagnen, Medien
    expect((await stella(`/projects/${pid}/channels`, { bearer: token })).status).toBe(200);
    expect((await stella(`/projects/${pid}/assets`, { bearer: token })).status).toBe(200);
  });

  it('Schlüssel verwalten im Browser: Klartext nur einmal, Liste ohne Hash, Projekt löschen entwertet', async () => {
    const created = await stella('/tokens', { method: 'POST', body: { name: 'Wegwerf', project_id: otherPid }, session: true });
    expect(created.status).toBe(201);
    expect(created.json.token).toMatch(/^stella_/);
    const list = await stella(`/tokens?project_id=${otherPid}`, { session: true });
    expect(list.json.tokens).toHaveLength(1);
    expect(JSON.stringify(list.json)).not.toContain(created.json.token);
    expect(JSON.stringify(list.json)).not.toContain('token_hash');
    expect((await stella('/projects', { bearer: created.json.token })).status).toBe(200);
    await stella(`/projects/${otherPid}`, { method: 'DELETE', session: true });
    expect((await stella('/projects', { bearer: created.json.token })).status).toBe(401);
  });

  it('ohne Stella-Variablen: keine Ziele, Senden abgelehnt, nichts geht ins Netz', async () => {
    stellaCalls = [];
    expect((await call(studioOff, 'GET', '/api/admin/studio/handoff/config')).json).toEqual({ targets: [] });
    const send = await call(studioOff, 'POST', '/api/admin/studio/handoff/send', { topic_id: topicId, target: 'stella' });
    expect(send.status).toBe(400);
    expect(send.json.error).toContain('nicht angebunden');
    expect((await call(studio, 'POST', '/api/admin/studio/handoff/send', { topic_id: topicId, target: 'myspace' })).status).toBe(400);
    expect(stellaCalls).toHaveLength(0);
  });

  it('Einstellungen zeigen Projekt und Kanäle, aber nie den Schlüssel', async () => {
    const cfg = await call(studio, 'GET', '/api/admin/studio/handoff/config');
    expect(cfg.json.targets).toHaveLength(1);
    expect(cfg.json.targets[0]).toMatchObject({ target: 'stella', reachable: true, url: STELLA, project: { id: pid, name: 'Zukunft ist relativ' } });
    const connected = cfg.json.targets[0].platforms.filter((p: { connected: boolean }) => p.connected).map((p: { platform: string }) => p.platform);
    expect(connected).toEqual(['tiktok']);
    expect(cfg.text).not.toContain(token);
  });

  it('sperrt die Übergabe ohne Einwilligung des Gasts', async () => {
    const [g] = await web<Row[]>`insert into studio_guests (topic_id, name, consent_status) values (${topicId}, 'Gast', 'offen') returning id`;
    const r = await call(studio, 'POST', '/api/admin/studio/handoff/send', { topic_id: topicId, target: 'stella' });
    expect(r.status).toBe(409);
    await web`delete from studio_guests where id = ${g.id}`;
  });

  it('legt Kampagne, Beiträge und Medien an; Video-Link als Variante, Caption, Medium am Beitrag', async () => {
    const r = await call(studio, 'POST', '/api/admin/studio/handoff/send', { topic_id: topicId, target: 'stella' });
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ target: 'stella', created: 3, stopped: null });

    const camps = await st`select name, external_ref, starts_on from campaigns where project_id = ${pid}`;
    expect(camps).toHaveLength(1);
    expect(camps[0]).toMatchObject({ name: '#36 Robotaxi statt Führerschein?', external_ref: `zir-topic:${topicId}`, starts_on: '2027-02-09' });

    const posts = await st<{ title: string; target_channel: string; channel_id: string | null; status: string; external_ref: string }[]>`
      select title, target_channel, channel_id, status, external_ref from posts where project_id = ${pid} order by title`;
    expect(posts.map((p) => [p.title, p.target_channel, Boolean(p.channel_id), p.status])).toEqual([
      ['Reel-Hook', 'instagram', false, 'scheduled'],
      ['These', 'linkedin', false, 'scheduled'],
      ['TikTok-Hook', 'tiktok', true, 'scheduled'],
    ]);

    const assets = await st<{ creative: string | null; length_s: number | null; locale: string | null; url: string }[]>`
      select creative, length_s, locale, url from assets where project_id = ${pid} order by creative nulls last`;
    expect(assets).toHaveLength(2);
    expect(assets[0]).toMatchObject({ length_s: 30, locale: 'de' });
    expect(assets[0].creative).toMatch(/^clip-[0-9a-f]{8}$/);
    expect(assets[1]).toMatchObject({ creative: null, url: 'https://drive.google.com/file/d/1BBBBBBBBBBBBBBB/view' });
    const [cap] = await st<{ text: string }[]>`select c.text from captions c join assets a on a.id = c.asset_id where a.creative is not null`;
    expect(cap.text).toContain('Text zur Folge');
    expect((await st`select 1 from post_assets`).length).toBe(3);

    // Studio vermerkt das Ziel; Hinweis bei fehlendem Kanal
    const studioPosts = await web<{ platform: string; handoff_target: string; handoff_ref: string; handoff_note: string | null }[]>`
      select platform, handoff_target, handoff_ref, handoff_note from studio_social_posts where topic_id = ${topicId}`;
    for (const p of studioPosts) expect(p).toMatchObject({ handoff_target: 'stella' });
    expect(studioPosts.find((p) => p.platform === 'instagram')?.handoff_note).toContain('keinen Instagram Reels-Kanal');
    expect(studioPosts.find((p) => p.platform === 'tiktok')?.handoff_note).toBeNull();
  });

  it('übergibt nichts doppelt; „Erneut senden“ aktualisiert und lässt „Veröffentlicht“ stehen', async () => {
    const again = await call(studio, 'POST', '/api/admin/studio/handoff/send', { topic_id: topicId, target: 'stella' });
    expect(again.json.created).toBe(0);
    expect(again.json.results.every((x: { result: string }) => x.result === 'uebersprungen')).toBe(true);

    // In Stella von Hand auf „Veröffentlicht“ gesetzt, im Studio Text geändert
    await st`update posts set status = 'published' where title = 'TikTok-Hook'`;
    await web`update studio_social_posts set body = 'Neuer Text' where id = ${postIds.tiktok}`;
    const resend = await call(studio, 'POST', '/api/admin/studio/handoff/send', {
      topic_id: topicId, target: 'stella', post_ids: [postIds.tiktok, postIds.linkedin], resend: true,
    });
    expect(resend.json.created).toBe(2);
    const [tt] = await st<{ body: string; status: string }[]>`select body, status from posts where title = 'TikTok-Hook'`;
    expect(tt).toMatchObject({ body: 'Neuer Text', status: 'published' });
    expect((await st`select 1 from posts where project_id = ${pid}`).length).toBe(3);
    expect((await st`select 1 from campaigns where project_id = ${pid}`).length).toBe(1);
    expect((await st`select 1 from assets where project_id = ${pid}`).length).toBe(2);
    expect((await st`select 1 from post_assets`).length).toBe(3);
  });

  it('falscher Schlüssel: verständlicher Fehler statt Absturz', async () => {
    const broken = createApp({
      sql: web, staticDir: null, runRssSync: async () => {}, log: () => {},
      studio: { fetchFn, env: { STELLA_URL: STELLA, STELLA_API_KEY: 'stella_ungueltig' } },
    });
    const cfg = await call(broken, 'GET', '/api/admin/studio/handoff/config');
    expect(cfg.json.targets[0]).toMatchObject({ target: 'stella', reachable: false });
    expect(cfg.json.targets[0].error).toContain('STELLA_API_KEY');
    const send = await call(broken, 'POST', '/api/admin/studio/handoff/send', { topic_id: topicId, target: 'stella', post_ids: [postIds.tiktok], resend: true });
    expect(send.status).toBe(502);
  });
});
