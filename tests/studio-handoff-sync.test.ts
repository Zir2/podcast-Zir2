/**
 * Rückmeldung „gepostet“ aus Postiz und Stella ins Studio (POST /handoff/sync).
 * 1. Reine Logik (shared/studioHandoffStatus.ts).
 * 2. API gegen echte Postgres-Datenbank "zir_handoff_sync_test"; Postiz und Stella
 *    über fetchFn nachgebildet. Ohne Postgres übersprungen.
 */
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../server/app.ts';
import { hashPassword } from '../server/auth.ts';
import { createDb, type Sql } from '../server/db.ts';
import { migrate } from '../server/migrate.ts';
import { parsePostizPosts, postizWindow, publishedPatch, stellaPublishedInfo } from '../shared/studioHandoffStatus.ts';

describe('Rückmeldung „gepostet“: Logik', () => {
  it('liest Postiz-Beiträge: PUBLISHED mit Link, ERROR mit Text, Unsinn wird übergangen', () => {
    const m = parsePostizPosts({
      posts: [
        { id: 'a', state: 'PUBLISHED', releaseURL: 'https://x.com/zir/status/1', publishDate: '2027-01-05T10:00:00Z' },
        { id: 'b', state: 'QUEUE' },
        { id: 'c', state: 'ERROR', error: 'Token abgelaufen' },
        { id: 'd', state: 'PUBLISHED', releaseURL: 'javascript:alert(1)' },
        null,
        { state: 'PUBLISHED' },
      ],
    });
    expect(m.get('a')).toEqual({ published: true, url: 'https://x.com/zir/status/1', at: '2027-01-05T10:00:00Z', error: null });
    expect(m.get('b')?.published).toBe(false);
    expect(m.get('c')).toMatchObject({ published: false, error: 'Token abgelaufen' });
    expect(m.get('d')).toMatchObject({ published: true, url: null });
    expect(m.size).toBe(4);
    expect(parsePostizPosts('kaputt').size).toBe(0);
  });

  it('Postiz-Zeitraum: ab einem Tag vor der ersten Übergabe bis morgen', () => {
    const now = new Date('2027-01-10T12:00:00Z');
    expect(postizWindow(['2027-01-05T08:00:00Z', '2027-01-03T08:00:00Z', ''], now)).toEqual({
      startDate: '2027-01-02T08:00:00.000Z',
      endDate: '2027-01-11T12:00:00.000Z',
    });
  });

  it('Stella: Posting-Log zählt, frühester Link gewinnt; Status „published“ reicht auch', () => {
    expect(stellaPublishedInfo([
      { published_at: '2027-01-06T10:00:00Z', url: 'https://tiktok.com/@zir/2' },
      { published_at: '2027-01-05T10:00:00Z', url: '' },
    ], 'scheduled')).toEqual({ published: true, url: 'https://tiktok.com/@zir/2', at: '2027-01-05T10:00:00Z', error: null });
    expect(stellaPublishedInfo([], 'published')).toMatchObject({ published: true, url: null });
    expect(stellaPublishedInfo([], 'draft').published).toBe(false);
  });

  it('setzt nur nach vorn und überschreibt keinen Link von Hand', () => {
    const pub = { published: true, url: 'https://neu.example/1', at: null, error: null };
    expect(publishedPatch({ status: 'geplant', published_url: null }, pub)).toEqual({ status: 'veroeffentlicht', published_url: 'https://neu.example/1' });
    expect(publishedPatch({ status: 'geplant', published_url: 'https://hand.example' }, pub)).toEqual({ status: 'veroeffentlicht', published_url: 'https://hand.example' });
    expect(publishedPatch({ status: 'veroeffentlicht', published_url: 'https://hand.example' }, pub)).toBeNull();
    expect(publishedPatch({ status: 'veroeffentlicht', published_url: null }, pub)).toEqual({ status: 'veroeffentlicht', published_url: 'https://neu.example/1' });
    expect(publishedPatch({ status: 'geplant', published_url: null }, { ...pub, published: false })).toBeNull();
    expect(publishedPatch({ status: 'geplant', published_url: null }, undefined)).toBeNull();
  });
});

const BASE_URL = process.env.TEST_DATABASE_URL ?? 'postgres://zir:zir@localhost:54329/zir';
const TEST_DB = 'zir_handoff_sync_test';

let available = false;
try {
  const probe = postgres(BASE_URL, { max: 1, connect_timeout: 2, onnotice: () => {} });
  await probe`select 1`;
  await probe.unsafe(`drop database if exists ${TEST_DB} with (force)`);
  await probe.unsafe(`create database ${TEST_DB}`);
  await probe.end();
  available = true;
} catch (e) {
  console.warn(`Rückmeldungs-Test übersprungen: kein Postgres (${(e as Error).message}).`);
}

const testUrl = (() => {
  const u = new URL(BASE_URL);
  u.pathname = `/${TEST_DB}`;
  return u.toString();
})();

const POSTIZ = 'https://postiz.test.invalid';
const STELLA = 'https://stella.test.invalid';
const SPID = '11111111-1111-4111-8111-111111111111';
const calls: string[] = [];

const fetchFn = (async (input: string | URL) => {
  const url = String(input);
  calls.push(url);
  if (url.startsWith(`${POSTIZ}/api/public/v1/posts?`)) {
    return Response.json({
      posts: [
        { id: 'pz-pub', state: 'PUBLISHED', releaseURL: 'https://www.linkedin.com/feed/update/1' },
        { id: 'pz-err', state: 'ERROR', error: 'Kanal getrennt' },
        { id: 'pz-queue', state: 'QUEUE' },
      ],
    });
  }
  if (url === `${STELLA}/api/projects`) return Response.json({ projects: [{ id: SPID, name: 'ZiR' }] });
  if (url === `${STELLA}/api/projects/${SPID}/posts/st-pub/publications`) {
    return Response.json({ publications: [{ published_at: '2027-01-05T18:00:00Z', url: 'https://www.tiktok.com/@zir/video/9' }] });
  }
  if (url === `${STELLA}/api/projects/${SPID}/posts/st-open/publications`) return Response.json({ publications: [] });
  if (url === `${STELLA}/api/projects/${SPID}/posts/st-open`) return Response.json({ post: { status: 'scheduled' } });
  return new Response('not found', { status: 404 });
}) as typeof fetch;

describe.skipIf(!available)('Rückmeldung „gepostet“: /handoff/sync', () => {
  let sql: Sql;
  let app: ReturnType<typeof createApp>;
  let cookie = '';
  let topicId = '';
  const ids: Record<string, string> = {};

  beforeAll(async () => {
    sql = createDb(testUrl);
    await migrate(sql, () => {});
    await sql`insert into admin_users (email, password_hash) values ('p@test.invalid', ${await hashPassword('ein-sehr-langes-passwort')})`;
    app = createApp({
      sql, staticDir: null, runRssSync: async () => {}, log: () => {},
      studio: { fetchFn, env: { POSTIZ_URL: POSTIZ, POSTIZ_API_KEY: 'k', STELLA_URL: STELLA, STELLA_API_KEY: 'stella_k' } },
    });
    const login = await app.request('http://localhost/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'p@test.invalid', password: 'ein-sehr-langes-passwort' }),
    });
    cookie = (login.headers.get('set-cookie') ?? '').split(';')[0];
    [{ id: topicId }] = await sql<{ id: string }[]>`insert into studio_topics (title) values ('Robotaxi') returning id`;
    const rows: [string, string, string, string, string | null][] = [
      ['pzPub', 'linkedin', 'postiz', 'pz-pub', null],
      ['pzErr', 'x', 'postiz', 'pz-err', null],
      ['pzQueue', 'facebook', 'postiz', 'pz-queue', null],
      ['stPub', 'tiktok', 'stella', 'st-pub', null],
      ['stOpen', 'instagram', 'stella', 'st-open', null],
      ['stHand', 'youtube_shorts', 'stella', 'st-pub', 'https://hand.example/link'],
    ];
    for (const [key, platform, target, ref, url] of rows) {
      const [r] = await sql<{ id: string }[]>`
        insert into studio_social_posts (topic_id, platform, body, status, handoff_target, handoff_ref, handoff_at, published_url)
        values (${topicId}, ${platform}, 'Text', 'geplant', ${target}, ${ref}, now() - interval '2 days', ${url}) returning id`;
      ids[key] = r.id;
    }
    // Nicht übergeben: wird nie abgefragt
    await sql`insert into studio_social_posts (topic_id, platform, body) values (${topicId}, 'tiktok', 'ohne Übergabe')`;
  });

  afterAll(async () => {
    await sql?.end({ timeout: 5 });
    const admin = postgres(BASE_URL, { max: 1, onnotice: () => {} });
    await admin.unsafe(`drop database if exists ${TEST_DB} with (force)`);
    await admin.end();
  });

  const sync = async () => {
    const res = await app.request('http://localhost/api/admin/studio/handoff/sync', {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ topic_id: topicId }),
    });
    return { status: res.status, json: await res.json() as { checked: number; updated: number; problems: string[] } };
  };

  it('übernimmt Veröffentlichtes mit Link, lässt Offenes, merkt Postiz-Fehler, behält Links von Hand', async () => {
    const r = await sync();
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ checked: 6, updated: 3, problems: [] });
    const rows = await sql<{ id: string; status: string; published_url: string | null; handoff_note: string | null }[]>`
      select id, status, published_url, handoff_note from studio_social_posts where topic_id = ${topicId}`;
    const by = (k: string) => rows.find((x) => x.id === ids[k])!;
    expect(by('pzPub')).toMatchObject({ status: 'veroeffentlicht', published_url: 'https://www.linkedin.com/feed/update/1' });
    expect(by('pzErr')).toMatchObject({ status: 'geplant', handoff_note: 'Postiz meldet: Kanal getrennt' });
    expect(by('pzQueue').status).toBe('geplant');
    expect(by('stPub')).toMatchObject({ status: 'veroeffentlicht', published_url: 'https://www.tiktok.com/@zir/video/9' });
    expect(by('stOpen').status).toBe('geplant');
    expect(by('stHand')).toMatchObject({ status: 'veroeffentlicht', published_url: 'https://hand.example/link' });
    expect(calls.filter((u) => u.includes('/public/v1/posts?'))).toHaveLength(1);
  });

  it('fertige Beiträge werden beim nächsten Mal nicht mehr abgefragt', async () => {
    calls.length = 0;
    const r = await sync();
    expect(r.json).toMatchObject({ checked: 3, updated: 0 });
    expect(calls.some((u) => u.includes('st-pub'))).toBe(false);
  });
});
