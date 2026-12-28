/**
 * Stella, Etappe 2: Profile, Kanaele, Kampagnen, Beitraege + reine Regeln.
 * Eigene Datenbank "stella_planung_test", danach geloescht. Ohne Postgres uebersprungen.
 */
import { resolve } from 'node:path';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hashPassword } from '../server/auth.ts';
import { createDb, type Sql } from '../server/db.ts';
import { createStellaApp } from '../stella/server/app.ts';
import { migrate } from '../stella/server/migrate.ts';
import { CHANNEL_COLORS, boardColumns, channelColors } from '../stella/shared/planning.ts';

describe('Stella-Regeln ohne Datenbank', () => {
  it('Board ohne Freigabekette blendet Review und Freigegeben aus', () => {
    expect(boardColumns(false)).toEqual(['idea', 'draft', 'scheduled', 'published']);
    expect(boardColumns(true)).toEqual(['idea', 'draft', 'review', 'approved', 'scheduled', 'published']);
  });

  it('Kanalfarben: nie Statusfarben, wer zuerst kam, behält seine Farbe', () => {
    const a = { id: 'aaaa', created_at: '2026-01-01T00:00:00Z' };
    const b = { id: 'bbbb', created_at: '2026-01-02T00:00:00Z' };
    const first = channelColors([a, b]);
    expect(new Set(Object.values(first)).size).toBe(2);
    for (const c of Object.values(first)) expect(CHANNEL_COLORS).toContain(c);
    // Ein neuer Kanal verschiebt keine bestehende Farbe
    const many = Array.from({ length: 5 }, (_, i) => ({ id: `n${i}`, created_at: `2026-02-0${i + 1}T00:00:00Z` }));
    const later = channelColors([b, ...many, a]);
    expect(later[a.id]).toBe(first[a.id]);
    expect(later[b.id]).toBe(first[b.id]);
    // Bis sechs Kanäle alle verschieden
    const six = channelColors([a, b, ...many.slice(0, 4)]);
    expect(new Set(Object.values(six)).size).toBe(6);
  });
});

const BASE_URL = process.env.TEST_DATABASE_URL ?? 'postgres://zir:zir@localhost:54329/zir';
const TEST_DB = 'stella_planung_test';

let available = false;
try {
  const probe = postgres(BASE_URL, { max: 1, connect_timeout: 2, onnotice: () => {} });
  await probe`select 1`;
  await probe.unsafe(`drop database if exists ${TEST_DB} with (force)`);
  await probe.unsafe(`create database ${TEST_DB}`);
  await probe.end();
  available = true;
} catch (e) {
  console.warn(`Stella-Planungstest übersprungen: kein Postgres (${(e as Error).message}).`);
}

const testUrl = (() => {
  const u = new URL(BASE_URL);
  u.pathname = `/${TEST_DB}`;
  return u.toString();
})();

let sql: Sql;
let app: ReturnType<typeof createStellaApp>;
let cookie = '';

async function call(path: string, method = 'GET', body?: unknown) {
  const res = await app.request(`http://localhost/api${path}`, {
    method,
    headers: { Cookie: cookie, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, data: text ? JSON.parse(text) : null };
}

describe.skipIf(!available)('Stella Etappe 2 (API)', () => {
  let brand = '';
  let avatar = '';

  beforeAll(async () => {
    sql = createDb(testUrl);
    await migrate(sql, () => {}, resolve('stella/db/migrations'));
    await sql`insert into users (email, password_hash) values ('b@test.invalid', ${await hashPassword('ein-langes-passwort')})`;
    app = createStellaApp({ sql, staticDir: null, log: () => {} });
    const login = await app.request('http://localhost/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'b@test.invalid', password: 'ein-langes-passwort' }),
    });
    cookie = (login.headers.get('set-cookie') ?? '').split(';')[0];
    brand = (await call('/projects', 'POST', { name: 'Marke', type: 'brand' })).data.project.id;
    avatar = (await call('/projects', 'POST', { name: 'Avatar', type: 'avatar' })).data.project.id;
  });

  afterAll(async () => {
    await sql?.end({ timeout: 5 });
    const admin = postgres(BASE_URL, { max: 1, onnotice: () => {} });
    await admin.unsafe(`drop database if exists ${TEST_DB} with (force)`);
    await admin.end();
  });

  it('Profile passen zum Projekttyp', async () => {
    expect((await call(`/projects/${brand}/profiles/brand-profile`)).data.profile.mission).toBe('');
    const saved = await call(`/projects/${brand}/profiles/brand-profile`, 'PUT', { mission: 'KI verständlich machen', tone: 'locker' });
    expect(saved.status).toBe(200);
    expect(saved.data.profile).toMatchObject({ mission: 'KI verständlich machen', tone: 'locker', audience: '' });
    // erneut speichern überschreibt statt zu verdoppeln
    await call(`/projects/${brand}/profiles/brand-profile`, 'PUT', { mission: 'Neu' });
    expect((await sql`select count(*)::int as n from brand_profiles`)[0].n).toBe(1);
    expect((await call(`/projects/${brand}/profiles/persona`)).status).toBe(409);
    expect((await call(`/projects/${avatar}/profiles/brand-visual`, 'PUT', {})).status).toBe(409);
    expect((await call(`/projects/${avatar}/profiles/visual-dna`, 'PUT', { appearance: 'kurze Haare' })).status).toBe(200);
    expect((await call(`/projects/${brand}/profiles/unsinn`)).status).toBe(404);
  });

  it('Kanäle: Status immer disconnected, Plattform unveränderlich, Link nur http(s)', async () => {
    const ch = await call(`/projects/${brand}/channels`, 'POST', { platform: 'instagram', name: 'ZiR Insta', url: 'https://instagram.com/zir' });
    expect(ch.status).toBe(201);
    expect(ch.data.channel.status).toBe('disconnected');
    expect((await call(`/projects/${brand}/channels`, 'POST', { platform: 'myspace', name: 'x' })).status).toBe(400);
    expect((await call(`/projects/${brand}/channels`, 'POST', { platform: 'x', name: 'x', url: 'javascript:alert(1)' })).status).toBe(400);
    expect((await call(`/projects/${brand}/channels/${ch.data.channel.id}`, 'PATCH', { platform: 'tiktok' })).status).toBe(409);
  });

  it('Beiträge: Kanal bestimmt die Plattform, fremde Kanäle/Kampagnen abgelehnt', async () => {
    const ch = (await call(`/projects/${brand}/channels`, 'POST', { platform: 'tiktok', name: 'ZiR TikTok' })).data.channel;
    const foreign = (await call(`/projects/${avatar}/channels`, 'POST', { platform: 'tiktok', name: 'A' })).data.channel;
    const camp = (await call(`/projects/${brand}/campaigns`, 'POST', { name: 'Folge #33', starts_on: '2027-01-05' })).data.campaign;

    const post = await call(`/projects/${brand}/posts`, 'POST', {
      title: 'Clip 1', body: 'Text', channel_id: ch.id, campaign_id: camp.id, scheduled_at: '2027-01-05T09:00:00Z',
    });
    expect(post.status).toBe(201);
    expect(post.data.post).toMatchObject({ target_channel: 'tiktok', status: 'draft', campaign_id: camp.id });
    expect(post.data.post.scheduled_at).toMatch(/^2027-01-05T09:00:00/);

    expect((await call(`/projects/${brand}/posts`, 'POST', { channel_id: ch.id, target_channel: 'instagram' })).status).toBe(400);
    expect((await call(`/projects/${brand}/posts`, 'POST', { channel_id: foreign.id })).status).toBe(404);
    expect((await call(`/projects/${brand}/posts`, 'POST', { status: 'irgendwas' })).status).toBe(400);

    // Filter nach Zeitraum
    const jan = await call(`/projects/${brand}/posts?from=2027-01-01T00:00:00Z&to=2027-02-01T00:00:00Z`);
    expect(jan.data.posts).toHaveLength(1);
    expect((await call(`/projects/${brand}/posts?from=2027-02-01T00:00:00Z`)).data.posts).toHaveLength(0);
    expect((await call(`/projects/${brand}/campaigns`)).data.campaigns[0].post_count).toBe(1);
  });

  it('Löschregeln: veröffentlichter Beitrag 409, Kanal/Kampagne lösen nur die Zuordnung', async () => {
    const ch = (await call(`/projects/${brand}/channels`, 'POST', { platform: 'linkedin', name: 'LI' })).data.channel;
    const camp = (await call(`/projects/${brand}/campaigns`, 'POST', { name: 'Löschtest' })).data.campaign;
    const post = (await call(`/projects/${brand}/posts`, 'POST', { channel_id: ch.id, campaign_id: camp.id, status: 'published' })).data.post;

    const blocked = await call(`/projects/${brand}/posts/${post.id}`, 'DELETE');
    expect(blocked.status).toBe(409);
    expect(blocked.data.error).toMatch(/zurück/);

    expect((await call(`/projects/${brand}/channels/${ch.id}`, 'DELETE')).status).toBe(200);
    expect((await call(`/projects/${brand}/campaigns/${camp.id}`, 'DELETE')).status).toBe(200);
    const after = (await call(`/projects/${brand}/posts/${post.id}`)).data.post;
    expect(after).toMatchObject({ channel_id: null, campaign_id: null, target_channel: 'linkedin' });

    await call(`/projects/${brand}/posts/${post.id}`, 'PATCH', { status: 'draft' });
    expect((await call(`/projects/${brand}/posts/${post.id}`, 'DELETE')).status).toBe(200);
  });

  it('Kampagnen: Ende vor Start abgelehnt, Daten bleiben JJJJ-MM-TT', async () => {
    expect((await call(`/projects/${brand}/campaigns`, 'POST', { name: 'X', starts_on: '2027-02-01', ends_on: '2027-01-01' })).status).toBe(400);
    const k = (await call(`/projects/${brand}/campaigns`, 'POST', { name: 'Y', starts_on: '2027-02-01' })).data.campaign;
    expect(k.starts_on).toBe('2027-02-01');
    const upd = await call(`/projects/${brand}/campaigns/${k.id}`, 'PATCH', { status: 'active', ends_on: '2027-02-10' });
    expect(upd.data.campaign).toMatchObject({ status: 'active', ends_on: '2027-02-10' });
  });

  it('Projekt löschen nimmt Kanäle, Kampagnen und Beiträge mit', async () => {
    const tmp = (await call('/projects', 'POST', { name: 'Weg', type: 'brand' })).data.project.id;
    await call(`/projects/${tmp}/channels`, 'POST', { platform: 'x', name: 'X' });
    await call(`/projects/${tmp}/posts`, 'POST', { title: 'weg' });
    expect((await call(`/projects/${tmp}`, 'DELETE')).status).toBe(200);
    expect((await sql`select count(*)::int as n from posts where project_id = ${tmp}`)[0].n).toBe(0);
    expect((await sql`select count(*)::int as n from channels where project_id = ${tmp}`)[0].n).toBe(0);
  });
});
