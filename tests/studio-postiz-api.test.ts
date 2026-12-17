/**
 * Übergabe an Postiz (server/api/studio.ts, /handoff/*) gegen eine echte Postgres-Datenbank.
 * Postiz und Google Drive werden über fetchFn nachgebildet, es geht nichts ins Netz.
 *
 * Braucht ein laufendes Postgres (lokal: `npm run db:up`). Eigene Datenbank
 * "zir_postiz_test", wird danach wieder gelöscht. Ohne Postgres übersprungen.
 */
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../server/app.ts';
import { hashPassword } from '../server/auth.ts';
import { createDb, type Sql } from '../server/db.ts';
import { migrate } from '../server/migrate.ts';

const BASE_URL = process.env.TEST_DATABASE_URL ?? 'postgres://zir:zir@localhost:54329/zir';
const TEST_DB = 'zir_postiz_test';

let available = false;
try {
  const probe = postgres(BASE_URL, { max: 1, connect_timeout: 2, onnotice: () => {} });
  await probe`select 1`;
  await probe.unsafe(`drop database if exists ${TEST_DB} with (force)`);
  await probe.unsafe(`create database ${TEST_DB}`);
  await probe.end();
  available = true;
} catch (e) {
  console.warn(`Postiz-API-Test übersprungen: kein Postgres unter ${BASE_URL} (${(e as Error).message}). Lokal: npm run db:up`);
}

const testUrl = (() => {
  const u = new URL(BASE_URL);
  u.pathname = `/${TEST_DB}`;
  return u.toString();
})();

const PATRICK = 'patrick@test.invalid';
const POSTIZ = 'https://postiz.test.invalid';
const VIDEO_ID = '1VideoOkAAAAAAAAAAAA';
const HTML_ID = '1NurHtmlBBBBBBBBBBBB';

let sql: Sql;
let withPostiz: ReturnType<typeof createApp>;
let withoutPostiz: ReturnType<typeof createApp>;
let cookie = '';

// Zustand der nachgebildeten Gegenstellen
let calls: { url: string; method: string; auth: string | null; body: unknown }[] = [];
let postsMode: 'ok' | 'limit-after-1' | 'reject' = 'ok';
let createdCount = 0;
const integrations = [
  { id: 'li', name: 'ZiR LinkedIn', identifier: 'linkedin-page', disabled: false },
  { id: 'yt', name: 'ZiR YouTube', identifier: 'youtube', disabled: false },
  { id: 'xx', name: 'ZiR X', identifier: 'x', disabled: false },
];

const fetchFn = (async (input: string | URL, init?: RequestInit) => {
  const url = String(input);
  const method = init?.method ?? 'GET';
  const headers = new Headers(init?.headers);
  let body: unknown = null;
  if (typeof init?.body === 'string') body = JSON.parse(init.body);
  else if (init?.body instanceof FormData) body = 'formdata';
  calls.push({ url, method, auth: headers.get('authorization'), body });

  if (url.startsWith('https://drive.google.com/')) {
    if (url.includes(VIDEO_ID)) {
      return new Response(new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112]), {
        status: 200,
        headers: { 'Content-Type': 'video/mp4', 'Content-Length': '8' },
      });
    }
    return new Response('<html>Google Drive</html>', { status: 200, headers: { 'Content-Type': 'text/html' } });
  }
  if (url === `${POSTIZ}/api/public/v1/integrations`) return Response.json(integrations);
  if (url === `${POSTIZ}/api/public/v1/upload`) {
    return Response.json({ id: 'media-1', path: `${POSTIZ}/uploads/clip.mp4`, status: 'ready' });
  }
  if (url === `${POSTIZ}/api/public/v1/posts`) {
    if (postsMode === 'reject') return Response.json({ message: ['settings.title is required'] }, { status: 400 });
    if (postsMode === 'limit-after-1' && createdCount >= 1) return Response.json({ message: 'Too Many Requests' }, { status: 429 });
    createdCount++;
    return Response.json([{ postId: `pz-${createdCount}`, integration: 'x' }]);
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
  let json: Record<string, unknown> = {};
  try {
    json = JSON.parse(text);
  } catch {
    // leer
  }
  return { status: res.status, json, text };
}

type Row = { id: string };
let topicId = '';
const postIds: Record<string, string> = {};

describe.skipIf(!available)('Übergabe an Postiz (/handoff)', () => {
  beforeAll(async () => {
    sql = createDb(testUrl);
    await migrate(sql, () => {});
    const hash = await hashPassword('ein-sehr-langes-passwort');
    await sql`insert into admin_users (email, password_hash) values (${PATRICK}, ${hash})`;
    const base = { sql, staticDir: null, runRssSync: async () => {}, log: () => {} };
    withPostiz = createApp({
      ...base,
      studio: { fetchFn, env: { POSTIZ_URL: `${POSTIZ}/`, POSTIZ_API_KEY: 'postiz-test-schluessel' } },
    });
    withoutPostiz = createApp({ ...base, studio: { fetchFn, env: {} } });
    const login = await withPostiz.request('http://localhost/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: PATRICK, password: 'ein-sehr-langes-passwort' }),
    });
    expect(login.status).toBe(200);
    cookie = (login.headers.get('set-cookie') ?? '').split(';')[0];

    [{ id: topicId }] = await sql<Row[]>`insert into studio_topics (title) values ('Robotaxi statt Führerschein?') returning id`;
    const [videoClip] = await sql<Row[]>`
      insert into studio_clips (topic_id, headline, video_url)
      values (${topicId}, 'Clip mit Video', ${`https://drive.google.com/file/d/${VIDEO_ID}/view?usp=sharing`}) returning id`;
    const [htmlClip] = await sql<Row[]>`
      insert into studio_clips (topic_id, headline, video_url)
      values (${topicId}, 'Clip ohne Freigabe', ${`https://drive.google.com/file/d/${HTML_ID}/view`}) returning id`;
    const rows: [string, string, string | null][] = [
      ['youtube_shorts', 'Robotaxi in 60 Sekunden', videoClip.id],
      ['linkedin', 'These zum Robotaxi', htmlClip.id],
      ['x', 'Kurz zum Robotaxi', null],
      ['tiktok', 'TikTok-Hook', videoClip.id],
    ];
    for (const [platform, hook, clipId] of rows) {
      const [r] = await sql<Row[]>`
        insert into studio_social_posts (topic_id, clip_id, platform, hook, body, hashtags, scheduled_date)
        values (${topicId}, ${clipId}, ${platform}, ${hook}, 'Text zur Folge', '#KI', '2027-02-09') returning id`;
      postIds[platform] = r.id;
    }
  });

  afterAll(async () => {
    await sql?.end({ timeout: 5 });
    const admin = postgres(BASE_URL, { max: 1, onnotice: () => {} });
    await admin.unsafe(`drop database if exists ${TEST_DB} with (force)`);
    await admin.end();
  });

  beforeEach(() => {
    calls = [];
    postsMode = 'ok';
  });

  it('Migration 0013: X ist ein erlaubter Kanal, die Vorlage social kennt X', async () => {
    const [tpl] = await sql<{ system_prompt: string }[]>`select system_prompt from studio_prompt_templates where key = 'social'`;
    expect(tpl.system_prompt).toContain('  * x:');
    await expect(
      sql`insert into studio_social_posts (topic_id, platform, body) values (${topicId}, 'mastodon', 'x')`
    ).rejects.toThrow();
  });

  it('ohne Postiz: Studio meldet "nicht angebunden", Übergabe wird abgelehnt, nichts geht ins Netz', async () => {
    const cfg = await call(withoutPostiz, 'GET', '/api/admin/studio/handoff/config');
    expect(cfg.status).toBe(200);
    expect(cfg.json).toEqual({ targets: [] });
    const send = await call(withoutPostiz, 'POST', '/api/admin/studio/handoff/send', { topic_id: topicId });
    expect(send.status).toBe(400);
    expect(String(send.json.error)).toContain('nicht angebunden');
    expect(calls).toHaveLength(0);
  });

  it('verlangt eine Anmeldung', async () => {
    const res = await withPostiz.request('http://localhost/api/admin/studio/handoff/config');
    expect(res.status).toBe(401);
  });

  it('zeigt die verbundenen Kanäle, aber nie den Schlüssel', async () => {
    const cfg = await call(withPostiz, 'GET', '/api/admin/studio/handoff/config');
    expect(cfg.status).toBe(200);
    expect(cfg.json.targets).toHaveLength(1);
    expect(cfg.json.targets[0]).toMatchObject({ configured: true, target: 'postiz', url: POSTIZ, reachable: true });
    const platforms = cfg.json.targets[0].platforms as { platform: string; connected: boolean }[];
    expect(platforms.filter((p) => p.connected).map((p) => p.platform).sort()).toEqual(['linkedin', 'x', 'youtube_shorts']);
    expect(cfg.text).not.toContain('postiz-test-schluessel');
    expect(calls[0].auth).toBe('postiz-test-schluessel');
  });

  it('sperrt die Übergabe ohne Einwilligung des Gasts', async () => {
    const [guest] = await sql<Row[]>`insert into studio_guests (topic_id, name) values (${topicId}, 'Gast') returning id`;
    const send = await call(withPostiz, 'POST', '/api/admin/studio/handoff/send', { topic_id: topicId });
    expect(send.status).toBe(409);
    await sql`delete from studio_guests where id = ${guest.id}`;
  });

  it('legt Entwürfe an, hängt das Drive-Video an, überspringt nicht verbundene Kanäle', async () => {
    const send = await call(withPostiz, 'POST', '/api/admin/studio/handoff/send', { topic_id: topicId });
    expect(send.status).toBe(200);
    const results = send.json.results as { post_id: string; result: string; note: string | null }[];
    const by = (platform: string) => results.find((r) => r.post_id === postIds[platform])!;
    expect(by('youtube_shorts')).toMatchObject({ result: 'angelegt', note: null });
    expect(by('linkedin').result).toBe('angelegt');
    expect(by('linkedin').note).toContain('Video bitte in Postiz anhängen');
    expect(by('x')).toMatchObject({ result: 'angelegt', note: null });
    expect(by('tiktok').result).toBe('uebersprungen');
    expect(by('tiktok').note).toContain('nicht verbunden');
    expect(send.json.created).toBe(3);

    const drafts = calls.filter((c) => c.url.endsWith('/posts')).map((c) => c.body as Record<string, unknown>);
    expect(drafts.every((d) => d.type === 'draft')).toBe(true);
    const yt = drafts.find((d) => JSON.stringify(d).includes('"__type":"youtube"')) as {
      posts: { value: { content: string; image: unknown[] }[]; settings: Record<string, unknown> }[];
    };
    expect(yt.posts[0].value[0].image).toEqual([{ id: 'media-1', path: `${POSTIZ}/uploads/clip.mp4` }]);
    expect(yt.posts[0].value[0].content).toBe('Robotaxi in 60 Sekunden\n\nText zur Folge\n\n#KI');
    expect(yt.posts[0].settings).toMatchObject({ title: 'Robotaxi in 60 Sekunden', type: 'public' });
    // Das gleiche Video wird nur einmal hochgeladen
    expect(calls.filter((c) => c.url.endsWith('/upload'))).toHaveLength(1);

    const stored = await sql<{ platform: string; handoff_target: string | null; handoff_ref: string | null; handoff_at: Date | null; status: string }[]>`
      select platform, handoff_target, handoff_ref, handoff_at, status from studio_social_posts where topic_id = ${topicId} order by platform`;
    const s = Object.fromEntries(stored.map((r) => [r.platform, r]));
    expect(s.youtube_shorts).toMatchObject({ handoff_target: 'postiz', status: 'entwurf' });
    expect(s.youtube_shorts.handoff_ref).toMatch(/^pz-/);
    expect(s.youtube_shorts.handoff_at).not.toBeNull();
    expect(s.tiktok.handoff_target).toBeNull();
  });

  it('übergibt nichts doppelt, außer mit "erneut senden"', async () => {
    const again = await call(withPostiz, 'POST', '/api/admin/studio/handoff/send', { topic_id: topicId });
    expect(again.json.created).toBe(0);
    expect(calls.filter((c) => c.url.endsWith('/posts'))).toHaveLength(0);

    const resend = await call(withPostiz, 'POST', '/api/admin/studio/handoff/send', {
      topic_id: topicId,
      post_ids: [postIds.x],
      resend: true,
    });
    expect(resend.json.created).toBe(1);
  });

  it('meldet abgelehnte Entwürfe verständlich und stoppt bei der Postiz-Grenze', async () => {
    postsMode = 'reject';
    const rejected = await call(withPostiz, 'POST', '/api/admin/studio/handoff/send', {
      topic_id: topicId,
      post_ids: [postIds.youtube_shorts],
      resend: true,
    });
    const r0 = (rejected.json.results as { result: string; note: string }[])[0];
    expect(r0.result).toBe('fehler');
    expect(r0.note).toContain('HTTP 400');
    expect(r0.note).toContain('settings.title is required');

    postsMode = 'limit-after-1';
    createdCount = 0;
    const limited = await call(withPostiz, 'POST', '/api/admin/studio/handoff/send', {
      topic_id: topicId,
      post_ids: [postIds.x, postIds.linkedin, postIds.youtube_shorts],
      resend: true,
    });
    expect(limited.status).toBe(200);
    expect(limited.json.created).toBe(1);
    expect(String(limited.json.stopped)).toContain('Grenze');
    const results = limited.json.results as { result: string }[];
    expect(results.filter((r) => r.result === 'fehler')).toHaveLength(2);
  });
});
