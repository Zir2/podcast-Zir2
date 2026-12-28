/**
 * Stella, Etappe 5: KI (manuelle Prompts, Vorschlaege ueber OpenRouter), Insights, Admin.
 * OpenRouter wird nachgebildet (fetchFn). Eigene Datenbank "stella_ki_test", danach
 * geloescht. Ohne Postgres werden die API-Tests uebersprungen.
 */
import { resolve } from 'node:path';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hashPassword } from '../server/auth.ts';
import { createDb, type Sql } from '../server/db.ts';
import { createStellaApp } from '../stella/server/app.ts';
import { migrate } from '../stella/server/migrate.ts';
import {
  buildCampaignPostsPrompt,
  buildMediaPrompt,
  monthLimitProblem,
  normalizeCampaignIdeas,
  normalizePostSuggestions,
  parseJsonLoose,
  profileContext,
  resolveModel,
} from '../stella/shared/ai.ts';

describe('Stella-KI-Logik ohne Datenbank', () => {
  it('JSON wird auch aus Markdown und Fließtext gelesen, sonst null', () => {
    expect(parseJsonLoose('{"a":1}')).toEqual({ a: 1 });
    expect(parseJsonLoose('Hier:\n```json\n{"posts":[]}\n```\nViel Spaß')).toEqual({ posts: [] });
    expect(parseJsonLoose('Klar! [{"name":"X"}] – fertig.')).toEqual([{ name: 'X' }]);
    expect(parseJsonLoose('leider nichts')).toBeNull();
  });

  it('Vorschläge werden bereinigt: unbekannte Plattform → null, leere fallen weg, Hashtag-Liste wird Text', () => {
    const s = normalizePostSuggestions({ posts: [
      { platform: 'TikTok', title: 'Hook', body: 'Text', hashtags: ['#a', '#b'] },
      { platform: 'myspace', title: 'Alt', body: '' },
      { platform: 'instagram', title: '', body: '' },
      { platform: 'linkedin', title: 'Nicht erlaubt', body: 'x' },
    ] }, ['tiktok', 'instagram']);
    expect(s).toEqual([
      { platform: 'tiktok', title: 'Hook', body: 'Text', hashtags: '#a #b' },
      { platform: null, title: 'Alt', body: '', hashtags: '' },
      { platform: null, title: 'Nicht erlaubt', body: 'x', hashtags: '' },
    ]);
    expect(normalizeCampaignIdeas([{ name: 'A', goal: 'g' }, { goal: 'ohne Name' }])).toEqual([{ name: 'A', goal: 'g', description: '' }]);
    expect(normalizeCampaignIdeas('quatsch')).toEqual([]);
  });

  it('Modell: Projekt vor Standard vor Umgebung; Monatsgrenze', () => {
    expect(resolveModel('p/m', 'd/m', 'e/m')).toBe('p/m');
    expect(resolveModel(null, ' ', 'e/m')).toBe('e/m');
    expect(resolveModel(null, '', undefined)).toBe('');
    expect(monthLimitProblem(1, 5)).toBeNull();
    expect(monthLimitProblem(5, 5)).toMatch(/Monatsgrenze erreicht/);
    expect(monthLimitProblem(0, 0)).toMatch(/ausgeschaltet/);
  });

  it('Prompts enthalten Profil, Beitrag und Format; leere Profilfelder fallen weg', () => {
    const profiles = { 'brand-profile': { tone: 'locker, neugierig', mission: '' }, 'brand-visual': { colors: 'Cyan auf Schwarz' } };
    expect(profileContext('brand', profiles)).toBe('Marke:\n- Tonalität: locker, neugierig\n\nMarkenbild:\n- Farben: Cyan auf Schwarz');
    expect(profileContext('avatar', profiles)).toBe('');
    const video = buildMediaPrompt('video', { projectName: 'ZiR', type: 'brand', profiles, post: { title: 'KI im Alltag', body: 'Text', hashtags: '', target_channel: 'tiktok' } });
    expect(video).toMatch(/Video/);
    expect(video).toMatch(/TikTok/);
    expect(video).toMatch(/KI im Alltag/);
    expect(video).toMatch(/Cyan auf Schwarz/);
    const posts = buildCampaignPostsPrompt({ projectName: 'ZiR', type: 'brand', profiles: {}, campaign: { name: 'Folge 33', goal: '', description: '' }, platforms: [], count: 3 });
    expect(posts.prompt).toMatch(/3 Beiträge/);
    expect(posts.system).toMatch(/JSON/);
  });
});

const BASE_URL = process.env.TEST_DATABASE_URL ?? 'postgres://zir:zir@localhost:54329/zir';
const TEST_DB = 'stella_ki_test';

let available = false;
try {
  const probe = postgres(BASE_URL, { max: 1, connect_timeout: 2, onnotice: () => {} });
  await probe`select 1`;
  await probe.unsafe(`drop database if exists ${TEST_DB} with (force)`);
  await probe.unsafe(`create database ${TEST_DB}`);
  await probe.end();
  available = true;
} catch (e) {
  console.warn(`Stella-KI-Test übersprungen: kein Postgres (${(e as Error).message}).`);
}

const testUrl = (() => {
  const u = new URL(BASE_URL);
  u.pathname = `/${TEST_DB}`;
  return u.toString();
})();

// Nachgebildetes OpenRouter: liefert, was der Test in `nextReply` hinterlegt.
let nextReply: { status: number; json: unknown } = { status: 200, json: {} };
const sent: Record<string, unknown>[] = [];
const fakeFetch = (async (_url: string, init?: RequestInit) => {
  sent.push(JSON.parse(String(init?.body ?? '{}')));
  return new Response(JSON.stringify(nextReply.json), { status: nextReply.status, headers: { 'Content-Type': 'application/json' } });
}) as unknown as typeof fetch;

const reply = (content: string, cost = 0.002) => ({
  status: 200,
  json: { choices: [{ message: { content } }], usage: { cost, prompt_tokens: 100, completion_tokens: 50 } },
});

let sql: Sql;
let app: ReturnType<typeof createStellaApp>;
let env: Record<string, string | undefined>;
let cookie = '';

async function call(path: string, method = 'GET', body?: unknown, auth?: string) {
  const res = await app.request(`http://localhost/api${path}`, {
    method,
    headers: {
      ...(auth ? { Authorization: `Bearer ${auth}` } : { Cookie: cookie }),
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, data: text ? JSON.parse(text) : null };
}

async function waitForJob(pid: string, jobId: string) {
  for (let i = 0; i < 100; i++) {
    const { data } = await call(`/projects/${pid}/jobs/${jobId}`);
    if (data.job.status === 'done' || data.job.status === 'failed') return data.job;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error('Auftrag wurde nicht fertig');
}

describe.skipIf(!available)('Stella Etappe 5 (API)', () => {
  let pid = '';
  let camp = '';
  let post = '';
  let tiktok = '';
  let projectToken = '';

  beforeAll(async () => {
    sql = createDb(testUrl);
    await migrate(sql, () => {}, resolve('stella/db/migrations'));
    await sql`insert into users (email, password_hash) values ('k@test.invalid', ${await hashPassword('ein-langes-passwort')})`;
    env = {};
    app = createStellaApp({ sql, staticDir: null, log: () => {}, env, fetchFn: fakeFetch });
    const login = await app.request('http://localhost/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'k@test.invalid', password: 'ein-langes-passwort' }),
    });
    cookie = (login.headers.get('set-cookie') ?? '').split(';')[0];
    pid = (await call('/projects', 'POST', { name: 'ZiR', type: 'brand' })).data.project.id;
    await call(`/projects/${pid}/profiles/brand-profile`, 'PUT', { tone: 'locker und neugierig' });
    camp = (await call(`/projects/${pid}/campaigns`, 'POST', { name: 'Folge #33', goal: 'Mehr Hörer' })).data.campaign.id;
    tiktok = (await call(`/projects/${pid}/channels`, 'POST', { platform: 'tiktok', name: 'ZiR TikTok' })).data.channel.id;
    post = (await call(`/projects/${pid}/posts`, 'POST', { campaign_id: camp, channel_id: tiktok, title: 'KI im Alltag', body: 'Was ändert sich?' })).data.post.id;
    projectToken = (await call('/tokens', 'POST', { name: 'Render', project_id: pid })).data.token;
  });

  afterAll(async () => {
    await sql?.end({ timeout: 5 });
    const admin = postgres(BASE_URL, { max: 1, onnotice: () => {} });
    await admin.unsafe(`drop database if exists ${TEST_DB} with (force)`);
    await admin.end();
  });

  it('Manueller Prompt: Entwurf aus Profil + Beitrag, speichern, Ergebnis wird Medium am Beitrag', async () => {
    const draft = await call(`/projects/${pid}/posts/${post}/prompts`);
    expect(draft.status).toBe(200);
    expect(draft.data.draft.video).toMatch(/KI im Alltag/);
    expect(draft.data.draft.video).toMatch(/locker und neugierig/);
    expect(draft.data.draft.image).toMatch(/Bild/);
    expect((await call(`/projects/${pid}/posts/${post}/prompts`, 'POST', { kind: 'audio', text: 'x' })).status).toBe(400);
    expect((await call(`/projects/${pid}/posts/${post}/prompts`, 'POST', { kind: 'video', text: '  ' })).status).toBe(400);
    const saved = await call(`/projects/${pid}/posts/${post}/prompts`, 'POST', { kind: 'video', text: draft.data.draft.video });
    expect(saved.status).toBe(201);
    const promptId = saved.data.prompt.id;
    expect((await call(`/projects/${pid}/posts/${post}/prompts/${promptId}/result`, 'POST', { url: 'ftp://x' })).status).toBe(400);
    const result = await call(`/projects/${pid}/posts/${post}/prompts/${promptId}/result`, 'POST', { url: 'https://drive.google.com/file/d/v1/view' });
    expect(result.status).toBe(201);
    const items = (await call(`/projects/${pid}/posts/${post}/assets`)).data.items;
    expect(items).toHaveLength(1);
    expect(items[0].asset).toMatchObject({ url: 'https://drive.google.com/file/d/v1/view', campaign_id: camp, source: 'manual_upload' });
    const list = (await call(`/projects/${pid}/posts/${post}/prompts`)).data.prompts;
    expect(list[0]).toMatchObject({ id: promptId, asset_id: result.data.asset_id });
  });

  it('Ohne Schlüssel oder ohne Modell: klare 400, kein Auftrag angelegt', async () => {
    const noKey = await call(`/projects/${pid}/campaign-ideas`, 'POST', {});
    expect(noKey.status).toBe(400);
    expect(noKey.data.error).toMatch(/OPENROUTER_API_KEY/);
    env.OPENROUTER_API_KEY = 'test-key';
    const noModel = await call(`/projects/${pid}/campaign-ideas`, 'POST', {});
    expect(noModel.status).toBe(400);
    expect(noModel.data.error).toMatch(/Kein KI-Modell/);
    expect((await call(`/projects/${pid}/jobs`)).data.jobs).toHaveLength(0);
  });

  it('Kampagnen-Ideen: Auftrag läuft durch, JSON aus Markdown gelesen, Kosten protokolliert', async () => {
    expect((await call('/admin/settings', 'PUT', { default_model: 'test/modell', monthly_limit_usd: 1 })).status).toBe(200);
    nextReply = reply('```json\n{"campaigns":[{"name":"Sommerreihe","goal":"Neue Hörer","description":"Drei Folgen"}]}\n```');
    const started = await call(`/projects/${pid}/campaign-ideas`, 'POST', { count: 2, hint: 'Sommer' });
    expect(started.status).toBe(202);
    expect(started.data.job).toMatchObject({ kind: 'campaign_ideas', model: 'test/modell' });
    const job = await waitForJob(pid, started.data.job.id);
    expect(job.status).toBe('done');
    expect(job.result.ideas).toEqual([{ name: 'Sommerreihe', goal: 'Neue Hörer', description: 'Drei Folgen' }]);
    const body = sent.at(-1)!;
    expect(body.model).toBe('test/modell');
    expect(body.response_format).toEqual({ type: 'json_object' });
    expect(JSON.stringify(body.messages)).toMatch(/Folge #33/); // bestehende Kampagnen nicht wiederholen
    const usage = (await call('/admin/usage')).data;
    expect(usage.month_cost_usd).toBeCloseTo(0.002);
    expect(usage.recent[0]).toMatchObject({ kind: 'campaign_ideas', model: 'test/modell', ok: true, project_name: 'ZiR' });
  });

  it('Beiträge vorschlagen: landen als Idee in der Kampagne, auf dem Kanal der Plattform, nicht in „Zu posten“', async () => {
    // Projektmodell geht vor dem Standard.
    await call(`/projects/${pid}`, 'PATCH', { llm_model: 'projekt/modell' });
    nextReply = reply(JSON.stringify({ posts: [
      { platform: 'tiktok', title: 'Hook 1', body: 'Text 1', hashtags: '#ki' },
      { platform: 'instagram', title: 'Hook 2', body: 'Text 2', hashtags: '' },
    ] }));
    const started = await call(`/projects/${pid}/campaigns/${camp}/generate-posts`, 'POST', { count: 2 });
    expect(started.status).toBe(202);
    expect(started.data.job.model).toBe('projekt/modell');
    const job = await waitForJob(pid, started.data.job.id);
    expect(job.status).toBe('done');
    expect(job.result.post_ids).toHaveLength(2);
    const posts = (await call(`/projects/${pid}/posts?campaign_id=${camp}`)).data.posts;
    const hook1 = posts.find((p: { title: string }) => p.title === 'Hook 1');
    expect(hook1).toMatchObject({ status: 'idea', channel_id: tiktok, target_channel: 'tiktok', hashtags: '#ki' });
    // instagram ist kein Kanal des Projekts -> nicht erlaubt, Plattform bleibt offen
    expect(posts.find((p: { title: string }) => p.title === 'Hook 2')).toMatchObject({ status: 'idea', target_channel: null, channel_id: null });
    const todo = (await call(`/projects/${pid}/todo`)).data.posts.map((p: { title: string }) => p.title);
    expect(todo).not.toContain('Hook 1');
    await call(`/projects/${pid}`, 'PATCH', { llm_model: null });
  });

  it('Kaputte Antworten: Auftrag schlägt fehl, mit Satz; Fehlaufruf wird ohne Kosten protokolliert', async () => {
    nextReply = reply('Tut mir leid, dazu kann ich nichts sagen.');
    let job = await waitForJob(pid, (await call(`/projects/${pid}/campaign-ideas`, 'POST', {})).data.job.id);
    expect(job.status).toBe('failed');
    expect(job.error).toMatch(/kein lesbares JSON/);
    nextReply = { status: 401, json: { error: { message: 'No auth credentials found' } } };
    job = await waitForJob(pid, (await call(`/projects/${pid}/campaign-ideas`, 'POST', {})).data.job.id);
    expect(job.status).toBe('failed');
    expect(job.error).toMatch(/No auth credentials/);
    const usage = (await call('/admin/usage')).data;
    expect(usage.recent[0]).toMatchObject({ ok: false, cost_usd: null });
    expect(usage.months[0].failed).toBeGreaterThanOrEqual(1);
  });

  it('Monatsgrenze: erreicht → 429, kein neuer Auftrag; 0 schaltet ab', async () => {
    await sql`insert into ai_usage (user_id, kind, model, cost_usd) select id, 'test', 'x', 1 from users`;
    const before = (await call(`/projects/${pid}/jobs`)).data.jobs.length;
    const hit = await call(`/projects/${pid}/campaign-ideas`, 'POST', {});
    expect(hit.status).toBe(429);
    expect(hit.data.error).toMatch(/Monatsgrenze erreicht/);
    await call('/admin/settings', 'PUT', { monthly_limit_usd: 0 });
    expect((await call(`/projects/${pid}/campaign-ideas`, 'POST', {})).data.error).toMatch(/ausgeschaltet/);
    expect((await call(`/projects/${pid}/jobs`)).data.jobs.length).toBe(before);
    expect((await call('/admin/settings', 'PUT', { monthly_limit_usd: -1 })).status).toBe(400);
    await call('/admin/settings', 'PUT', { monthly_limit_usd: 50 });
    const status = (await call('/admin/ai-status')).data;
    expect(status).toMatchObject({ openrouter: true, default_model: 'test/modell', monthly_limit_usd: 50, image_provider: null, video_provider: null });
  });

  it('Insights: je Kanal und Tag ein Stand, erneutes Eintragen ersetzt, Unsinn abgelehnt', async () => {
    expect((await call(`/projects/${pid}/insights`, 'POST', { channel_id: tiktok, measured_on: '2027-01-01' })).status).toBe(400);
    expect((await call(`/projects/${pid}/insights`, 'POST', { channel_id: tiktok, measured_on: '2027-01-01', followers: -3 })).status).toBe(400);
    expect((await call(`/projects/${pid}/insights`, 'POST', { measured_on: '2027-01-01', followers: 3 })).status).toBe(400);
    const a = await call(`/projects/${pid}/insights`, 'POST', { channel_id: tiktok, measured_on: '2027-01-01', followers: '1.200', views: 5000 });
    expect(a.status).toBe(201);
    expect(a.data.insight).toMatchObject({ followers: 1200, views: 5000, likes: null });
    const b = await call(`/projects/${pid}/insights`, 'POST', { channel_id: tiktok, measured_on: '2027-01-01', followers: 1250 });
    expect(b.status).toBe(200);
    expect(b.data.replaced).toBe(true);
    await call(`/projects/${pid}/insights`, 'POST', { channel_id: tiktok, measured_on: '2027-01-08', followers: 1400 });
    const list = (await call(`/projects/${pid}/insights`)).data.insights;
    expect(list.map((r: { followers: number }) => r.followers)).toEqual([1400, 1250]);
    // Kanal geloescht: Zahlen bleiben, ohne Kanal (Spec 4.3)
    const yt = (await call(`/projects/${pid}/channels`, 'POST', { platform: 'youtube', name: 'YT' })).data.channel.id;
    await call(`/projects/${pid}/insights`, 'POST', { channel_id: yt, measured_on: '2027-01-02', views: 10 });
    await call(`/projects/${pid}/channels/${yt}`, 'DELETE');
    const orphan = (await call(`/projects/${pid}/insights`)).data.insights.find((r: { views: number }) => r.views === 10);
    expect(orphan.channel_id).toBeNull();
    expect((await call(`/projects/${pid}/insights/${orphan.id}`, 'DELETE')).status).toBe(200);
  });

  it('Admin: Modellprofile, Audit-Protokoll mit Seiten', async () => {
    expect((await call('/admin/models', 'POST', { name: 'Schnell', model: 'kein modell!' })).status).toBe(400);
    const m = await call('/admin/models', 'POST', { name: 'Schnell', model: 'openai/gpt-4o-mini' });
    expect(m.status).toBe(201);
    expect((await call('/admin/models', 'POST', { name: 'Doppelt', model: 'openai/gpt-4o-mini' })).status).toBe(409);
    expect((await call('/admin/models')).data.models).toHaveLength(1);
    expect((await call(`/admin/models/${m.data.model.id}`, 'DELETE')).status).toBe(200);
    const page1 = (await call('/admin/audit?limit=3')).data.events;
    expect(page1).toHaveLength(3);
    expect(page1[0]).toMatchObject({ action: 'delete', entity: 'model_profile', email: 'k@test.invalid' });
    const page2 = (await call(`/admin/audit?limit=3&before=${encodeURIComponent(page1[2].created_at)}`)).data.events;
    expect(page2.length).toBeGreaterThan(0);
    expect(page2[0].created_at < page1[2].created_at).toBe(true);
    expect((await call('/admin/audit?entity=generation_job')).data.events.every((e: { entity: string }) => e.entity === 'generation_job')).toBe(true);
  });

  it('Projektschlüssel: keine KI, keine Insights, kein Admin (403)', async () => {
    expect((await call(`/projects/${pid}/posts/${post}/prompts`, 'GET', undefined, projectToken)).status).toBe(403);
    expect((await call(`/projects/${pid}/campaign-ideas`, 'POST', {}, projectToken)).status).toBe(403);
    expect((await call(`/projects/${pid}/jobs`, 'GET', undefined, projectToken)).status).toBe(403);
    expect((await call(`/projects/${pid}/insights`, 'GET', undefined, projectToken)).status).toBe(403);
    expect((await call('/admin/usage', 'GET', undefined, projectToken)).status).toBe(403);
    // die Medien-Flaeche geht weiter
    expect((await call(`/projects/${pid}/assets`, 'GET', undefined, projectToken)).status).toBe(200);
  });
});
