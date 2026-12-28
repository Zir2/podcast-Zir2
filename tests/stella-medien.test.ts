/**
 * Stella, Etappe 3: Mediathek (Varianten, Captions), Medien am Beitrag, Posting-Log.
 * Eigene Datenbank "stella_medien_test", danach geloescht. Ohne Postgres uebersprungen.
 */
import { resolve } from 'node:path';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hashPassword } from '../server/auth.ts';
import { createDb, type Sql } from '../server/db.ts';
import { createStellaApp } from '../stella/server/app.ts';
import { migrate } from '../stella/server/migrate.ts';
import { calendarMarks, normalizeTags, postText, variantMatrices, variantProblem, type Asset, type Publication } from '../stella/shared/media.ts';
import type { Channel } from '../stella/shared/planning.ts';

describe('Stella-Medienregeln ohne Datenbank', () => {
  it('Tags: klein, ohne #, ohne Doppelte; Unsinn abgelehnt', () => {
    expect(normalizeTags('#KI, ki , Zukunft,,')).toEqual(['ki', 'zukunft']);
    expect(normalizeTags(['A', 'a', ' b '])).toEqual(['a', 'b']);
    expect(normalizeTags([1])).toBeNull();
    expect(normalizeTags(42)).toBeNull();
  });

  it('Variante braucht alle Achsen, einzelnes Medium keine', () => {
    expect(variantProblem({ creative: null, campaign_id: null, length_s: null, locale: null })).toBeNull();
    expect(variantProblem({ creative: 'clip-1', campaign_id: 'k', length_s: 30, locale: 'de' })).toBeNull();
    expect(variantProblem({ creative: 'clip-1', campaign_id: null, length_s: 30, locale: null })).toMatch(/Kampagne, Sprache/);
  });

  it('Varianten-Matrix: Zeilen Sprachen, Spalten Längen', () => {
    const base = { project_id: 'p', title: '', tags: [], url: 'https://x', thumb_url: null, source: 'manual_upload', format: '', created_at: '', updated_at: '' } as const;
    const assets = [
      { ...base, id: '1', campaign_id: 'k', creative: 'clip-1', length_s: 60, locale: 'de' },
      { ...base, id: '2', campaign_id: 'k', creative: 'clip-1', length_s: 30, locale: 'en' },
      { ...base, id: '3', campaign_id: 'k', creative: 'clip-1', length_s: 30, locale: 'de' },
      { ...base, id: '4', campaign_id: null, creative: null, length_s: null, locale: null },
    ] as Asset[];
    const [m, ...rest] = variantMatrices(assets);
    expect(rest).toHaveLength(0);
    expect(m.lengths).toEqual([30, 60]);
    expect(m.locales).toEqual(['de', 'en']);
    expect(m.cells['de|30'].id).toBe('3');
    expect(m.cells['en|60']).toBeUndefined();
  });

  it('Text zum Kopieren setzt Aufhänger, Text und Hashtags zusammen', () => {
    expect(postText({ title: 'Hook', body: ' Text ', hashtags: '#ki' })).toBe('Hook\n\nText\n\n#ki');
    expect(postText({ title: '', body: 'Nur Text', hashtags: '' })).toBe('Nur Text');
  });

  it('Kalender-Markierungen nur aus dem Posting-Log, mit Kürzel und Kanalfarbe', () => {
    const channels = [{ id: 'c1', platform: 'tiktok', name: 'ZiR' }] as Channel[];
    const pubs = [{ id: 'p1', post_id: 'x', channel_id: 'c1', published_at: '2027-01-05T12:00:00Z', url: '', note: '', created_at: '', post_title: 'Clip' }] as Publication[];
    const marks = calendarMarks(pubs, channels, { c1: '#7c3aed' });
    const all = [...marks.values()].flat();
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ short: 'TT', color: '#7c3aed', post_id: 'x' });
    expect(calendarMarks([], channels, {}).size).toBe(0);
  });
});

const BASE_URL = process.env.TEST_DATABASE_URL ?? 'postgres://zir:zir@localhost:54329/zir';
const TEST_DB = 'stella_medien_test';

let available = false;
try {
  const probe = postgres(BASE_URL, { max: 1, connect_timeout: 2, onnotice: () => {} });
  await probe`select 1`;
  await probe.unsafe(`drop database if exists ${TEST_DB} with (force)`);
  await probe.unsafe(`create database ${TEST_DB}`);
  await probe.end();
  available = true;
} catch (e) {
  console.warn(`Stella-Medientest übersprungen: kein Postgres (${(e as Error).message}).`);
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

describe.skipIf(!available)('Stella Etappe 3 (API)', () => {
  let pid = '';
  let other = '';
  let camp = '';
  let camp2 = '';
  let tiktok = '';
  let insta = '';

  beforeAll(async () => {
    sql = createDb(testUrl);
    await migrate(sql, () => {}, resolve('stella/db/migrations'));
    await sql`insert into users (email, password_hash) values ('m@test.invalid', ${await hashPassword('ein-langes-passwort')})`;
    app = createStellaApp({ sql, staticDir: null, log: () => {} });
    const login = await app.request('http://localhost/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'm@test.invalid', password: 'ein-langes-passwort' }),
    });
    cookie = (login.headers.get('set-cookie') ?? '').split(';')[0];
    pid = (await call('/projects', 'POST', { name: 'ZiR', type: 'brand' })).data.project.id;
    other = (await call('/projects', 'POST', { name: 'Anders', type: 'brand' })).data.project.id;
    camp = (await call(`/projects/${pid}/campaigns`, 'POST', { name: 'Folge #33' })).data.campaign.id;
    camp2 = (await call(`/projects/${pid}/campaigns`, 'POST', { name: 'Folge #34' })).data.campaign.id;
    tiktok = (await call(`/projects/${pid}/channels`, 'POST', { platform: 'tiktok', name: 'ZiR TikTok' })).data.channel.id;
    insta = (await call(`/projects/${pid}/channels`, 'POST', { platform: 'instagram', name: 'ZiR Insta' })).data.channel.id;
  });

  afterAll(async () => {
    await sql?.end({ timeout: 5 });
    const admin = postgres(BASE_URL, { max: 1, onnotice: () => {} });
    await admin.unsafe(`drop database if exists ${TEST_DB} with (force)`);
    await admin.end();
  });

  it('Medium als Link: Pflicht, nur http(s), Felder geprüft', async () => {
    expect((await call(`/projects/${pid}/assets`, 'POST', { title: 'ohne Link' })).status).toBe(400);
    expect((await call(`/projects/${pid}/assets`, 'POST', { url: 'javascript:alert(1)' })).status).toBe(400);
    expect((await call(`/projects/${pid}/assets`, 'POST', { url: 'https://drive.google.com/x', locale: 'Deutsch' })).status).toBe(400);
    expect((await call(`/projects/${pid}/assets`, 'POST', { url: 'https://drive.google.com/x', length_s: 2.5 })).status).toBe(400);
    const single = await call(`/projects/${pid}/assets`, 'POST', {
      url: 'https://drive.google.com/file/d/abc/view', title: 'Cover', tags: '#Cover, KI', format: '1:1', source: 'manual_upload',
    });
    expect(single.status).toBe(201);
    expect(single.data.asset).toMatchObject({ title: 'Cover', tags: ['cover', 'ki'], creative: null, caption_text: '' });
    // leere Tag-Liste geht auch
    const empty = await call(`/projects/${pid}/assets`, 'POST', { url: 'https://example.com/a.mp4', tags: [] });
    expect(empty.data.asset.tags).toEqual([]);
    // fremdes Projekt sieht es nicht
    expect((await call(`/projects/${other}/assets/${single.data.asset.id}`)).status).toBe(404);
  });

  it('Variante: alle Achsen nötig (409), erneutes Eintragen ersetzt statt verdoppelt', async () => {
    const incomplete = await call(`/projects/${pid}/assets`, 'POST', { url: 'https://x.test/1', creative: 'clip-1', length_s: 30 });
    expect(incomplete.status).toBe(409);
    expect(incomplete.data.error).toMatch(/Kampagne/);
    // auch die Datenbank haelt dagegen
    await expect(sql`insert into assets (project_id, url, creative) values (${pid}, 'https://x.test', 'clip-x')`).rejects.toThrow(/assets_variant_complete/);

    const v = { campaign_id: camp, creative: 'clip-1', length_s: 30, locale: 'de' };
    const first = await call(`/projects/${pid}/assets`, 'POST', { ...v, url: 'https://x.test/alt', title: 'Clip 1', tags: ['hook'] });
    expect(first.status).toBe(201);
    const again = await call(`/projects/${pid}/assets`, 'POST', { ...v, url: 'https://x.test/neu' });
    expect(again.status).toBe(200);
    expect(again.data.replaced).toBe(true);
    expect(again.data.asset).toMatchObject({ id: first.data.asset.id, url: 'https://x.test/neu', title: 'Clip 1', tags: ['hook'] });
    expect((await call(`/projects/${pid}/assets?creative=clip-1`)).data.assets).toHaveLength(1);
  });

  it('Titel, Tags und Kampagne gelten fürs ganze Konzept; neue Zelle erbt sie', async () => {
    const en = await call(`/projects/${pid}/assets`, 'POST', { campaign_id: camp, creative: 'clip-1', length_s: 30, locale: 'en', url: 'https://x.test/en' });
    expect(en.data.asset).toMatchObject({ title: 'Clip 1', tags: ['hook'] });
    const long = await call(`/projects/${pid}/assets`, 'POST', { campaign_id: camp, creative: 'clip-1', length_s: 60, locale: 'de', url: 'https://x.test/60' });

    await call(`/projects/${pid}/assets/${en.data.asset.id}`, 'PATCH', { title: 'Clip eins', tags: 'ki, hook' });
    const all = (await call(`/projects/${pid}/assets?creative=clip-1`)).data.assets as Asset[];
    expect(all).toHaveLength(3);
    for (const a of all) expect(a).toMatchObject({ title: 'Clip eins', tags: ['ki', 'hook'] });

    // Kampagne wechseln nimmt alle Varianten mit
    await call(`/projects/${pid}/assets/${long.data.asset.id}`, 'PATCH', { campaign_id: camp2 });
    expect((await call(`/projects/${pid}/assets?campaign_id=${camp2}`)).data.assets).toHaveLength(3);
    // Variante ohne Kampagne geht nicht
    expect((await call(`/projects/${pid}/assets/${long.data.asset.id}`, 'PATCH', { campaign_id: null })).status).toBe(409);
    // Zelle auf eine belegte Zelle schieben: 409 mit Satz
    const clash = await call(`/projects/${pid}/assets/${long.data.asset.id}`, 'PATCH', { length_s: 30 });
    expect(clash.status).toBe(409);
    expect(clash.data.error).toMatch(/gibt es in der Kampagne schon/);
    await call(`/projects/${pid}/assets/${long.data.asset.id}`, 'PATCH', { campaign_id: camp });
  });

  it('Caption gehört zum Medium und wird beim Anhängen als Kopie übernommen', async () => {
    const asset = (await call(`/projects/${pid}/assets?creative=clip-1`)).data.assets.find((a: Asset) => a.locale === 'de' && a.length_s === 30);
    const cap = await call(`/projects/${pid}/assets/${asset.id}/caption`, 'PUT', { text: 'Deutsche Caption', hashtags: '#ki' });
    expect(cap.data.asset).toMatchObject({ caption_text: 'Deutsche Caption', caption_hashtags: '#ki' });

    const post = (await call(`/projects/${pid}/posts`, 'POST', { title: 'Clip 1', body: 'Text', channel_id: tiktok, campaign_id: camp })).data.post;
    const att = await call(`/projects/${pid}/posts/${post.id}/assets`, 'POST', { asset_id: asset.id });
    expect(att.status).toBe(201);
    expect(att.data.items[0]).toMatchObject({ asset_id: asset.id, caption: 'Deutsche Caption\n\n#ki' });
    expect(att.data.items[0].asset.url).toBe(asset.url);
    expect((await call(`/projects/${pid}/posts/${post.id}/assets`, 'POST', { asset_id: asset.id })).status).toBe(409);

    // Kopie, keine geteilte Referenz: Aenderungen beeinflussen sich nicht
    await call(`/projects/${pid}/posts/${post.id}/assets/${asset.id}`, 'PATCH', { caption: 'Für TikTok gekürzt' });
    expect((await call(`/projects/${pid}/assets/${asset.id}`)).data.asset.caption_text).toBe('Deutsche Caption');
    await call(`/projects/${pid}/assets/${asset.id}/caption`, 'PUT', { text: 'Neu', hashtags: '' });
    expect((await call(`/projects/${pid}/posts/${post.id}/assets`)).data.items[0].caption).toBe('Für TikTok gekürzt');

    // Medium aus fremdem Projekt laesst sich nicht anhaengen
    const foreign = (await call(`/projects/${other}/assets`, 'POST', { url: 'https://x.test/f' })).data.asset;
    expect((await call(`/projects/${pid}/posts/${post.id}/assets`, 'POST', { asset_id: foreign.id })).status).toBe(404);
    // Medium löschen löst es vom Beitrag
    const tmp = (await call(`/projects/${pid}/assets`, 'POST', { url: 'https://x.test/tmp' })).data.asset;
    await call(`/projects/${pid}/posts/${post.id}/assets`, 'POST', { asset_id: tmp.id });
    expect((await call(`/projects/${pid}/assets/${tmp.id}`, 'DELETE')).status).toBe(200);
    expect((await call(`/projects/${pid}/posts/${post.id}/assets`)).data.items).toHaveLength(1);
  });

  it('Posting-Log: Zeitpunkt Pflicht, kein Doppel-Abhaken, Löschschutz, Kalender nur aus Log', async () => {
    const post = (await call(`/projects/${pid}/posts`, 'POST', { title: 'Log', channel_id: tiktok, scheduled_at: '2027-01-05T09:00:00Z' })).data.post;
    // ein Beitrag auf "Veröffentlicht" ohne Log-Eintrag
    await call(`/projects/${pid}/posts`, 'POST', { title: 'Nur Status', channel_id: insta, status: 'published', scheduled_at: '2027-01-06T09:00:00Z' });

    expect((await call(`/projects/${pid}/posts/${post.id}/publications`, 'POST', { channel_id: tiktok })).status).toBe(400);
    expect((await call(`/projects/${pid}/posts/${post.id}/publications`, 'POST', { channel_id: tiktok, published_at: '2027-01-05T12:00:00Z', url: 'ftp://x' })).status).toBe(400);
    const otherChannel = (await call(`/projects/${other}/channels`, 'POST', { platform: 'x', name: 'X' })).data.channel.id;
    expect((await call(`/projects/${pid}/posts/${post.id}/publications`, 'POST', { channel_id: otherChannel, published_at: '2027-01-05T12:00:00Z' })).status).toBe(404);

    const ok = await call(`/projects/${pid}/posts/${post.id}/publications`, 'POST', {
      channel_id: tiktok, published_at: '2027-01-05T12:00:00Z', url: 'https://www.tiktok.com/@zir/video/1', set_published: true,
    });
    expect(ok.status).toBe(201);
    expect(ok.data.post.status).toBe('published');
    expect(ok.data.publication.published_at).toMatch(/^2027-01-05T12:00:00/);

    const twice = await call(`/projects/${pid}/posts/${post.id}/publications`, 'POST', { channel_id: tiktok, published_at: '2027-01-05T13:00:00Z' });
    expect(twice.status).toBe(409);
    expect(twice.data.error).toMatch(/schon als gepostet/);
    // anderer Kanal desselben Beitrags geht
    expect((await call(`/projects/${pid}/posts/${post.id}/publications`, 'POST', { channel_id: insta, published_at: '2027-01-07T08:00:00Z' })).status).toBe(201);

    // Kalender-Abruf: nur Log-Einträge, nicht der Beitrag mit Status allein
    const cal = (await call(`/projects/${pid}/publications?from=2027-01-01T00:00:00Z&to=2027-02-01T00:00:00Z`)).data.publications as Publication[];
    expect(cal).toHaveLength(2);
    expect(cal.map((p) => p.post_title)).toEqual(['Log', 'Log']);
    expect(cal[0].platform).toBe('tiktok');
    expect((await call(`/projects/${pid}/publications?channel_id=${insta}`)).data.publications).toHaveLength(1);

    // Löschschutz: erst austragen, dann Status zurück, dann löschen
    await call(`/projects/${pid}/posts/${post.id}`, 'PATCH', { status: 'draft' });
    const blocked = await call(`/projects/${pid}/posts/${post.id}`, 'DELETE');
    expect(blocked.status).toBe(409);
    expect(blocked.data.error).toMatch(/Schon gepostet/);
    const pubs = (await call(`/projects/${pid}/posts/${post.id}/publications`)).data.publications as Publication[];
    const fixed = await call(`/projects/${pid}/posts/${post.id}/publications/${pubs[0].id}`, 'PATCH', { url: 'https://www.tiktok.com/@zir/video/2' });
    expect(fixed.data.publication.url).toMatch(/video\/2$/);
    for (const p of pubs) expect((await call(`/projects/${pid}/posts/${post.id}/publications/${p.id}`, 'DELETE')).status).toBe(200);
    expect((await call(`/projects/${pid}/posts/${post.id}`, 'DELETE')).status).toBe(200);
  });

  it('Kampagne mit Medien lässt sich nicht löschen; Zähler stimmt', async () => {
    const k = (await call(`/projects/${pid}/campaigns`, 'POST', { name: 'Mit Medien' })).data.campaign.id;
    const a = (await call(`/projects/${pid}/assets`, 'POST', { url: 'https://x.test/k', campaign_id: k })).data.asset;
    expect((await call(`/projects/${pid}/campaigns/${k}`)).data.campaign.asset_count).toBe(1);
    const blocked = await call(`/projects/${pid}/campaigns/${k}`, 'DELETE');
    expect(blocked.status).toBe(409);
    expect(blocked.data.error).toMatch(/Mediathek/);
    await call(`/projects/${pid}/assets/${a.id}`, 'PATCH', { campaign_id: null });
    expect((await call(`/projects/${pid}/campaigns/${k}`, 'DELETE')).status).toBe(200);
  });

  it('Suche und Filter in der Mediathek', async () => {
    expect((await call(`/projects/${pid}/assets?q=cover`)).data.assets).toHaveLength(1);
    expect((await call(`/projects/${pid}/assets?tag=ki`)).data.assets.length).toBeGreaterThanOrEqual(4);
    expect((await call(`/projects/${pid}/assets?q=100%25`)).data.assets).toHaveLength(0);
    const none = (await call(`/projects/${pid}/assets?campaign_id=none`)).data.assets as Asset[];
    expect(none.every((a) => a.campaign_id === null)).toBe(true);
  });
});
