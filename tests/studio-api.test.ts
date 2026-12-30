/**
 * Studio-API gegen eine echte Postgres-Datenbank (server/api/studio.ts).
 *
 * Braucht ein laufendes Postgres. Lokal: `npm run db:up`, dann `npm test`.
 * Der Test legt eine eigene Datenbank "zir_studio_test" an und loescht sie
 * danach wieder - die normale Entwicklungsdatenbank bleibt unberuehrt.
 * Ohne erreichbares Postgres wird der Test uebersprungen (mit Hinweis).
 */
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../server/app.ts';
import { hashPassword } from '../server/auth.ts';
import { closeDb, createDb, type Db } from '../server/db.ts';
import { importBackup } from '../server/importBackup.ts';
import { migrate } from '../server/migrate.ts';
import { hashStudioToken } from '../server/api/studio.ts';
import { BACKUP_FORMAT, BACKUP_TABLES, BACKUP_VERSION } from '../shared/backupTables.ts';

const BASE_URL = process.env.TEST_DATABASE_URL ?? 'postgres://zir:zir@localhost:54329/zir';
const TEST_DB = 'zir_studio_test';

let available = false;
try {
  const probe = postgres(BASE_URL, { max: 1, connect_timeout: 2, onnotice: () => {} });
  await probe`select 1`;
  await probe.unsafe(`drop database if exists ${TEST_DB} with (force)`);
  await probe.unsafe(`create database ${TEST_DB}`);
  await probe.end();
  available = true;
} catch (e) {
  console.warn(`Studio-API-Test uebersprungen: kein Postgres unter ${BASE_URL} (${(e as Error).message}). Lokal: npm run db:up`);
}

const testUrl = (() => {
  const u = new URL(BASE_URL);
  u.pathname = `/${TEST_DB}`;
  return u.toString();
})();

let database: Db;
// Direkter Zugriff zum Vorbereiten und Nachpruefen der Testdaten
let sql: Db['$client'];
let app: ReturnType<typeof createApp>;
const sent: { url: string; body: Record<string, unknown> }[] = [];
let aiResponse: Record<string, unknown> = {};
let busyModel = '';
const freeModel = (id: string) => ({ id, name: id, context_length: 1000, pricing: { prompt: '0', completion: '0' } });
const openRouterModels = [
  freeModel('test/frei:free'),
  freeModel('test/ersatz:free'),
  { id: 'test/bezahlt', pricing: { prompt: '0.000001', completion: '0.000002' } },
];

const PATRICK = 'patrick@test.invalid';
const TOBIAS = 'tobias@test.invalid';
const cookies: Record<string, string> = {};

async function call(method: string, path: string, opts: { as?: string; body?: unknown; bearer?: string } = {}) {
  const headers: Record<string, string> = {};
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  if (opts.as) headers.Cookie = cookies[opts.as];
  if (opts.bearer) headers.Authorization = `Bearer ${opts.bearer}`;
  const res = await app.request(`http://localhost${path}`, {
    method,
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const text = await res.text();
  let json: unknown = text;
  try {
    json = JSON.parse(text);
  } catch {
    // Datei oder leere Antwort
  }
  return { status: res.status, json: json as Record<string, unknown> & unknown[], text, res };
}
const db = (as: string, body: Record<string, unknown>) => call('POST', '/api/admin/studio/db', { as, body });

describe.skipIf(!available)('Studio-API', () => {
  beforeAll(async () => {
    database = createDb(testUrl);
    sql = database.$client;
    await migrate(database, () => {});
    const hash = await hashPassword('ein-sehr-langes-passwort');
    await sql`insert into admin_users (email, password_hash) values (${PATRICK}, ${hash}), (${TOBIAS}, ${hash})`;
    const fetchFn = (async (url: string | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}'));
      sent.push({ url: String(url), body });
      if (String(url).endsWith('/models')) return new Response(JSON.stringify({ data: openRouterModels }), { status: 200 });
      if (String(url).includes('openrouter')) {
        const model = JSON.parse(String(init?.body)).model as string;
        if (model === busyModel) return new Response('{}', { status: 429 });
        return new Response(JSON.stringify(aiResponse), { status: 200 });
      }
      return new Response('{}', { status: 200 });
    }) as typeof fetch;
    app = createApp({
      db: database,
      staticDir: null,
      runRssSync: async () => {
        throw new Error('nicht im Test');
      },
      log: () => {},
      studio: {
        fetchFn,
        env: {
          OPENROUTER_API_KEY: 'test',
          RESEND_API_KEY: 'test',
          STUDIO_MAIL_FROM: 'Studio <s@test.invalid>',
          STUDIO_SOCIAL_WEBHOOK_URL: 'https://n8n.test.invalid/webhook/zir-social',
          STUDIO_SOCIAL_WEBHOOK_SECRET: 'geheimer-webhook-schluessel',
        },
      },
    });
    for (const email of [PATRICK, TOBIAS]) {
      const res = await call('POST', '/api/auth/login', { body: { email, password: 'ein-sehr-langes-passwort' } });
      expect(res.status).toBe(200);
      cookies[email] = (res.res.headers.get('set-cookie') ?? '').split(';')[0];
    }
  });

  afterAll(async () => {
    if (database) await closeDb(database);
    const admin = postgres(BASE_URL, { max: 1, onnotice: () => {} });
    await admin.unsafe(`drop database if exists ${TEST_DB} with (force)`);
    await admin.end();
  });

  let topicId = '';
  let keepGuestId = '';

  it('verlangt eine Anmeldung', async () => {
    expect((await call('GET', '/api/admin/studio/me')).status).toBe(401);
    expect((await call('POST', '/api/admin/studio/db', { body: { op: 'select', table: 'studio_topics' } })).status).toBe(401);
  });

  it('legt Mitglieder beim ersten Besuch an', async () => {
    const me = await call('GET', '/api/admin/studio/me', { as: PATRICK });
    expect(me.json).toMatchObject({ email: PATRICK, member: { name: 'Patrick' } });
    await call('GET', '/api/admin/studio/me', { as: TOBIAS });
    const members = await db(PATRICK, { op: 'select', table: 'studio_members', order: 'name' });
    expect((members.json as unknown as { email: string }[]).map((m) => m.email)).toEqual([PATRICK, TOBIAS]);
  });

  it('Themen: anlegen, aendern, Verlauf mit Namen, Datum als Text', async () => {
    const created = await db(PATRICK, {
      op: 'insert',
      table: 'studio_topics',
      row: { title: 'Der Algorithmus erzieht dich', episode_number: 33, recording_date: '2027-01-05' },
    });
    expect(created.status).toBe(200);
    topicId = (created.json as unknown as { id: string }).id;
    expect(created.json).toMatchObject({ recording_date: '2027-01-05', status: 'vorschlag' });

    const updated = await db(TOBIAS, { op: 'update', table: 'studio_topics', eq: { id: topicId }, patch: { status: 'angenommen' } });
    expect(updated.json).toMatchObject({ status: 'angenommen', updated_by_email: TOBIAS });

    const history = await db(PATRICK, { op: 'select', table: 'studio_topic_history', eq: { topic_id: topicId }, order: 'id' });
    const rows = history.json as unknown as { action: string; changed_by_email: string; id: unknown }[];
    expect(rows.map((r) => [r.action, r.changed_by_email])).toEqual([
      ['angelegt', PATRICK],
      ['geaendert', TOBIAS],
    ]);
    expect(typeof rows[0].id).toBe('number');
  });

  it('Freigaben: nur die eigene Spalte, Kommentar bei Gelb/Rot', async () => {
    const members = (await db(PATRICK, { op: 'select', table: 'studio_members' })).json as unknown as { id: string; email: string }[];
    const tobiasId = members.find((m) => m.email === TOBIAS)!.id;

    const foreign = await db(PATRICK, {
      op: 'upsert', table: 'studio_approvals', onConflict: 'topic_id,member_id',
      row: { topic_id: topicId, member_id: tobiasId, color: 'gruen' },
    });
    expect(foreign.status).toBe(403);

    const noComment = await db(PATRICK, {
      op: 'upsert', table: 'studio_approvals', onConflict: 'topic_id,member_id',
      row: { topic_id: topicId, color: 'rot' },
    });
    expect(noComment.status).toBe(400);

    const own = await db(PATRICK, {
      op: 'upsert', table: 'studio_approvals', onConflict: 'topic_id,member_id',
      row: { topic_id: topicId, color: 'gelb', comment: 'Quelle fehlt' },
    });
    expect(own.status).toBe(200);
    const again = await db(PATRICK, {
      op: 'upsert', table: 'studio_approvals', onConflict: 'topic_id,member_id',
      row: { topic_id: topicId, color: 'gruen', comment: null },
    });
    expect(again.json).toMatchObject({ color: 'gruen' });

    // Tobias darf Patricks Freigabe nicht loeschen
    const del = await db(TOBIAS, { op: 'delete', table: 'studio_approvals', eq: { topic_id: topicId, member_id: (own.json as unknown as { member_id: string }).member_id } });
    expect(del.status).toBe(403);
  });

  it('sperrt fremde Tabellen, verbotene Aktionen und unbekannte Spalten', async () => {
    expect((await db(PATRICK, { op: 'select', table: 'admin_users' })).status).toBe(403);
    expect((await db(PATRICK, { op: 'select', table: 'admin_sessions' })).status).toBe(403);
    expect((await db(PATRICK, { op: 'delete', table: 'studio_runs', eq: { kind: 'paket' } })).status).toBe(403);
    expect((await db(PATRICK, { op: 'insert', table: 'studio_topic_history', row: { topic_id: topicId, action: 'angelegt' } })).status).toBe(403);
    expect((await db(PATRICK, { op: 'update', table: 'episodes', eq: { episode: 1 }, patch: { title: 'x' } })).status).toBe(403);
    expect((await db(PATRICK, { op: 'select', table: 'studio_topics', eq: { 'title; drop table x': 1 } })).status).toBe(400);
    expect((await db(PATRICK, { op: 'select', table: 'studio_topics', order: 'title desc; --' })).status).toBe(400);
    expect((await db(PATRICK, { op: 'delete', table: 'studio_topics' })).status).toBe(400);
  });

  it('Einstellungen: Zahlen als Zahl, Listen als Liste', async () => {
    const s = await db(PATRICK, {
      op: 'update', table: 'studio_ai_settings', eq: { id: 1 },
      patch: { monthly_limit_usd: 2.5, active_platforms: ['tiktok', 'linkedin'], notify_email: true },
    });
    expect(s.json).toMatchObject({ monthly_limit_usd: 2.5, active_platforms: ['tiktok', 'linkedin'] });
  });

  it('KI-Auftrag ueber OpenRouter (nachgebildet) inkl. Kosten und Limit', async () => {
    const run = await db(PATRICK, {
      op: 'insert', table: 'studio_runs',
      row: { kind: 'paket', topic_id: topicId, mode: 'server', system_prompt: 'sys', prompt: 'Bitte Paket' },
    });
    const runId = (run.json as unknown as { id: string }).id;
    // Nur kostenlose Modelle kommen auf die Liste
    expect((await call('POST', '/api/admin/studio/ai/models', { as: PATRICK, body: { model_id: 'test/bezahlt' } })).status).toBe(400);
    expect((await call('POST', '/api/admin/studio/ai/models', { as: PATRICK, body: { model_id: 'test/frei:free', activate: true } })).status).toBe(201);
    expect((await call('POST', '/api/admin/studio/ai/models', { as: PATRICK, body: { model_id: 'test/ersatz:free' } })).status).toBe(201);
    aiResponse = {
      choices: [{ message: { content: '{"leitfaden":"x","fakten":[]}', annotations: [{ type: 'url_citation', url_citation: { url: 'https://quelle.test', title: 'Q' } }] } }],
      usage: { cost: 1.25, prompt_tokens: 10, completion_tokens: 20 },
    };
    const res = await call('POST', '/api/admin/studio/ai/run', { as: PATRICK, body: { run_id: runId } });
    expect(res.status).toBe(200);
    const ai = sent.find((s) => s.url.endsWith('/chat/completions'))!;
    expect(ai.body).toMatchObject({ model: 'test/frei:free', messages: [{ role: 'system' }, { role: 'user', content: 'Bitte Paket' }] });

    const [done] = (await db(PATRICK, { op: 'select', table: 'studio_runs', eq: { id: runId } })).json as unknown as Record<string, unknown>[];
    expect(done).toMatchObject({ status: 'fertig', cost_usd: 1.25, citations: [{ url: 'https://quelle.test', title: 'Q' }] });

    // Zweiter Aufruf: Auftrag ist nicht mehr offen
    expect((await call('POST', '/api/admin/studio/ai/run', { as: PATRICK, body: { run_id: runId } })).status).toBe(409);

    expect((await call('GET', '/api/admin/studio/month-cost', { as: PATRICK })).json).toEqual({ cost_usd: 1.25 });
    const run2 = await db(PATRICK, { op: 'insert', table: 'studio_runs', row: { kind: 'paket', mode: 'server', prompt: 'noch eins' } });

    // Ueberlastetes Modell: das naechste der Liste springt ein
    busyModel = 'test/frei:free';
    const run2Id = (run2.json as unknown as { id: string }).id;
    expect((await call('POST', '/api/admin/studio/ai/run', { as: PATRICK, body: { run_id: run2Id } })).status).toBe(200);
    const [second] = (await db(PATRICK, { op: 'select', table: 'studio_runs', eq: { id: run2Id } })).json as unknown as { model: string }[];
    expect(second.model).toBe('test/ersatz:free');
    busyModel = '';

    // Tageslimit zaehlt jeden Aufruf, auch den abgewiesenen
    const list = (await call('GET', '/api/admin/studio/ai/models', { as: PATRICK })).json;
    expect(list).toMatchObject({ requestsToday: 3, dailyLimit: 45, apiKeyConfigured: true });
    await sql`update studio_ai_usage set requests = 45`;
    const run3 = await db(PATRICK, { op: 'insert', table: 'studio_runs', row: { kind: 'paket', mode: 'server', prompt: 'zu viel' } });
    const limited = await call('POST', '/api/admin/studio/ai/run', { as: PATRICK, body: { run_id: (run3.json as unknown as { id: string }).id } });
    expect(limited.status).toBe(429);
    expect(String(limited.json.error)).toContain('Tageslimit');
  });

  it('Kostenpflichtiges Modell: nur mit Zustimmung, nie als Ausweiche, bis zum Monatslimit', async () => {
    await sql`delete from studio_ai_usage`;
    const add = (body: Record<string, unknown>) => call('POST', '/api/admin/studio/ai/models', { as: PATRICK, body });
    expect((await add({ model_id: 'test/bezahlt' })).status).toBe(400);
    expect((await add({ model_id: 'test/bezahlt', accept_cost: true })).status).toBe(201);
    const list = (await call('GET', '/api/admin/studio/ai/models', { as: PATRICK })).json as unknown as { models: { id: string; model_id: string; paid: boolean }[] };
    const paid = list.models.find((m) => m.model_id === 'test/bezahlt')!;
    expect(paid.paid).toBe(true);

    const start = async () => {
      const run = await db(PATRICK, { op: 'insert', table: 'studio_runs', row: { kind: 'paket', mode: 'server', prompt: 'x' } });
      sent.length = 0;
      return call('POST', '/api/admin/studio/ai/run', { as: PATRICK, body: { run_id: (run.json as unknown as { id: string }).id } });
    };
    const used = () => sent.filter((s) => s.url.endsWith('/chat/completions')).map((s) => s.body.model);

    // Ist das kostenlose aktive Modell ueberlastet, springt das bezahlte nicht ein
    busyModel = 'test/frei:free';
    expect((await start()).status).toBe(200);
    expect(used()).toEqual(['test/frei:free', 'test/ersatz:free']);
    busyModel = '';

    // Aktiv gewaehlt wird es genutzt
    await call('POST', '/api/admin/studio/ai/models/limit', { as: PATRICK, body: { monthly_limit_usd: 100 } });
    expect((await call('POST', `/api/admin/studio/ai/models/${paid.id}/activate`, { as: PATRICK, body: {} })).status).toBe(200);
    expect((await start()).status).toBe(200);
    expect(used()).toEqual(['test/bezahlt']);

    // Limit erreicht: kein bezahlter Aufruf mehr, ein kostenloses uebernimmt
    expect((await call('POST', '/api/admin/studio/ai/models/limit', { as: PATRICK, body: { monthly_limit_usd: 0 } })).status).toBe(200);
    expect((await start()).status).toBe(200);
    expect(used()).not.toContain('test/bezahlt');
  });

  it('E-Mail-Hinweis geht an das andere Mitglied', async () => {
    await db(PATRICK, { op: 'upsert', table: 'studio_approvals', onConflict: 'topic_id,member_id', row: { topic_id: topicId, color: 'rot', comment: 'zu speziell' } });
    sent.length = 0;
    const res = await call('POST', '/api/admin/studio/notify', { as: PATRICK, body: { event: 'freigabe', topic_id: topicId } });
    expect(res.json).toEqual({ sent: 1 });
    expect(sent[0].body).toMatchObject({ to: [TOBIAS] });
    expect(String(sent[0].body.text)).toContain('zu speziell');
  });

  it('Einwilligung: protokolliert, wer wann den Status geaendert hat', async () => {
    const g = await db(PATRICK, { op: 'insert', table: 'studio_guests', row: { topic_id: topicId, name: 'Protokoll-Gast' } });
    const id = (g.json as unknown as { id: string }).id;
    await db(TOBIAS, { op: 'update', table: 'studio_guests', eq: { id }, patch: { consent_status: 'erteilt' } });
    await db(TOBIAS, { op: 'update', table: 'studio_guests', eq: { id }, patch: { notes: 'nur Notiz' } });
    const log = (await db(PATRICK, { op: 'select', table: 'studio_guest_consent_log', eq: { guest_id: id }, order: 'id' })).json as unknown as Record<string, unknown>[];
    expect(log.map((e) => [e.action, e.old_status, e.new_status, e.changed_by_email])).toEqual([
      ['status', null, 'offen', PATRICK],
      ['status', 'offen', 'erteilt', TOBIAS],
    ]);
    expect(typeof log[1].changed_at).toBe('string');
    // Protokoll ist nicht beschreibbar
    expect((await db(PATRICK, { op: 'update', table: 'studio_guest_consent_log', eq: { guest_id: id }, patch: { changed_by_email: 'x' } })).status).toBe(403);
    await db(PATRICK, { op: 'delete', table: 'studio_guests', eq: { id } });
  });

  it('Studio-Schluessel: nur fuer das Studio, nicht fuer Backup', async () => {
    const [p] = await sql<{ id: string }[]>`select id from admin_users where email = ${PATRICK}`;
    const token = 'zir_test-schluessel-mit-genug-zeichen';
    await sql`insert into studio_api_tokens (name, token_hash, admin_id) values ('Test', ${hashStudioToken(token)}, ${p.id})`;
    expect((await call('GET', '/api/admin/studio/me', { bearer: token })).json).toMatchObject({ email: PATRICK });
    expect((await call('GET', '/api/admin/backup/episodes', { bearer: token })).status).toBe(401);
    expect((await call('GET', '/api/admin/studio/me', { bearer: 'zir_falscher-schluessel-xxxxxxxx' })).status).toBe(401);
    await sql`update studio_api_tokens set revoked_at = now()`;
    expect((await call('GET', '/api/admin/studio/me', { bearer: token })).status).toBe(401);
  });

  it('Einwilligungsformulare: hochladen, abrufen, loeschen, keine fremden Pfade', async () => {
    const guest = await db(PATRICK, { op: 'insert', table: 'studio_guests', row: { topic_id: topicId, name: 'Erika Muster' } });
    const guestId = (guest.json as unknown as { id: string }).id;
    const path = `/api/admin/studio/files/studio-einwilligungen/${guestId}/123-formular.pdf`;
    const data = Buffer.from('%PDF-1.4 test').toString('base64');
    expect((await call('POST', path, { as: PATRICK, body: { content_type: 'application/pdf', data } })).status).toBe(201);
    const got = await call('GET', path, { as: PATRICK });
    expect(got.status).toBe(200);
    expect(got.res.headers.get('content-type')).toBe('application/pdf');
    expect(got.text).toBe('%PDF-1.4 test');
    // Haengt an Gast und Folge, liegt in der Datenbank (kein Volume noetig)
    const [row] = await sql<{ topic_id: string; guest_id: string; size_bytes: number }[]>`select topic_id, guest_id, size_bytes from studio_files`;
    expect(row).toEqual({ topic_id: topicId, guest_id: guestId, size_bytes: 13 });
    // Die Dateien selbst sind ueber /db nicht abrufbar
    expect((await db(PATRICK, { op: 'select', table: 'studio_files' })).status).toBe(403);
    expect((await call('GET', path)).status).toBe(401);
    const fakePdf = Buffer.from('<html><script>alert(1)</script>').toString('base64');
    expect((await call('POST', '/api/admin/studio/files/studio-einwilligungen/gast-1/fake.pdf', { as: PATRICK, body: { content_type: 'application/pdf', data: fakePdf } })).status).toBe(400);
    expect((await call('POST', '/api/admin/studio/files/studio-einwilligungen/x.html', { as: PATRICK, body: { content_type: 'text/html', data } })).status).toBe(400);
    expect((await call('GET', '/api/admin/studio/files/studio-einwilligungen/..%2F..%2Fetc%2Fpasswd', { as: PATRICK })).status).toBe(400);
    expect((await call('GET', '/api/admin/studio/files/anderer-bucket/a.pdf', { as: PATRICK })).status).toBe(404);
    expect((await call('DELETE', path, { as: PATRICK })).status).toBe(200);
    expect((await call('GET', path, { as: PATRICK })).status).toBe(404);
    // Gast loeschen raeumt seine Formulare mit ab
    await call('POST', path, { as: PATRICK, body: { content_type: 'application/pdf', data } });
    await db(PATRICK, { op: 'delete', table: 'studio_guests', eq: { id: guestId } });
    const [{ n }] = await sql<{ n: number }[]>`select count(*)::int as n from studio_files`;
    expect(n).toBe(0);
    // Fuer den Backup-Test: ein Formular, das das Einspielen ueberleben muss
    const keep = await db(PATRICK, { op: 'insert', table: 'studio_guests', row: { topic_id: topicId, name: 'Max Muster' } });
    keepGuestId = (keep.json as unknown as { id: string }).id;
    await call('POST', `/api/admin/studio/files/studio-einwilligungen/${keepGuestId}/1-form.pdf`, { as: PATRICK, body: { content_type: 'application/pdf', data } });
  });

  it('Cloud-Links & Social-Webhook: sperrt ohne Gast-Einwilligung und uebergibt Video-Link an den Webhook', async () => {
    const cfg = await call('GET', '/api/admin/studio/social/config', { as: PATRICK });
    expect(cfg.status).toBe(200);
    expect(cfg.json).toEqual({ configured: true });

    // Cloud-Ordner in Einstellungen + Cloud-Video-Link am Clip speichern
    const settingsRes = await db(PATRICK, {
      op: 'update',
      table: 'studio_ai_settings',
      eq: { id: 1 },
      patch: { cloud_folder_url: 'https://drive.google.com/drive/folders/zir-clips' },
    });
    expect(settingsRes.status).toBe(200);

    const clipRes = await db(PATRICK, {
      op: 'insert',
      table: 'studio_clips',
      row: {
        topic_id: topicId,
        headline: 'KI im Alltag',
        status: 'freigegeben',
        video_url: 'https://drive.google.com/file/d/clip1/view',
      },
    });
    expect(clipRes.status).toBe(200);
    const clipId = (clipRes.json as unknown as { id: string }).id;

    const postRes = await db(PATRICK, {
      op: 'insert',
      table: 'studio_social_posts',
      row: {
        topic_id: topicId,
        clip_id: clipId,
        platform: 'tiktok',
        scheduled_date: '2027-01-12',
        hook: 'Erste Sekunde',
        body: 'Beitragstext',
        hashtags: '#KI',
        status: 'entwurf',
      },
    });
    expect(postRes.status).toBe(200);
    const postId = (postRes.json as unknown as { id: string }).id;

    // Solange Gast keepGuestId noch auf "offen" steht, blockiert der Webhook-Versand mit 409
    const blocked = await call('POST', '/api/admin/studio/social/publish', {
      as: PATRICK,
      body: { topic_id: topicId },
    });
    expect(blocked.status).toBe(409);

    // Einwilligung erteilen -> Versand an Webhook laeuft durch und setzt Entwurf auf geplant
    await db(PATRICK, {
      op: 'update',
      table: 'studio_guests',
      eq: { id: keepGuestId },
      patch: { consent_status: 'erteilt' },
    });
    sent.length = 0;
    const pub = await call('POST', '/api/admin/studio/social/publish', {
      as: PATRICK,
      body: { topic_id: topicId, post_ids: [postId] },
    });
    expect(pub.status).toBe(200);
    expect(pub.json).toEqual({ ok: true, sent: 1, updated: 1 });
    expect(sent).toHaveLength(1);
    expect(sent[0].url).toBe('https://n8n.test.invalid/webhook/zir-social');
    expect(sent[0].body).toMatchObject({
      schema: 'zir.social.publish.v1',
      topic: { id: topicId },
      posts: [
        {
          id: postId,
          platform: 'tiktok',
          clip: { id: clipId, video_url: 'https://drive.google.com/file/d/clip1/view' },
        },
      ],
    });

    const updatedPosts = await db(PATRICK, { op: 'select', table: 'studio_social_posts', eq: { id: postId } });
    expect((updatedPosts.json as unknown as Array<{ status: string }>)[0].status).toBe('geplant');

    // Episoden-Links duerfen im Studio fuer Volltextsuche & Themenfinder gelesen, aber nicht direkt beschrieben werden
    const linksRead = await db(PATRICK, { op: 'select', table: 'episode_links' });
    expect(linksRead.status).toBe(200);
    const linksWrite = await db(PATRICK, { op: 'delete', table: 'episode_links', eq: { title: 'x' } });
    expect(linksWrite.status).toBe(403);
  });

  it('Backup: Studio-Tabellen sind drin, Import doppelt den Verlauf nicht', async () => {
    const tables: Record<string, unknown[]> = {};
    for (const t of BACKUP_TABLES) {
      const res = await call('GET', `/api/admin/backup/${t}`, { as: PATRICK });
      expect(res.status).toBe(200);
      tables[t] = res.json as unknown as unknown[];
    }
    const backup = { format: BACKUP_FORMAT, version: BACKUP_VERSION, created_at: new Date().toISOString(), source: 'test', row_counts: {}, tables };
    const historyBefore = tables.studio_topic_history.length;
    expect(historyBefore).toBeGreaterThan(2);

    const counts = await importBackup(database, backup, { replace: true });
    expect(counts.studio_topic_history).toBe(historyBefore);
    expect(counts.studio_topics).toBe(1);
    // Formulare (nicht im JSON-Backup) bleiben erhalten und haengen am selben Gast
    const files = await sql<{ guest_id: string }[]>`select guest_id from studio_files`;
    expect(files.map((f) => f.guest_id)).toEqual([keepGuestId]);
    expect(counts.studio_guests).toBe(1);
    // Einwilligungs-Protokoll wird 1:1 uebernommen, nicht doppelt
    expect(counts.studio_guest_consent_log).toBe(tables.studio_guest_consent_log.length);

    // Nach dem Import laufen neue Verlaufs-Eintraege weiter (Sequenz). Direkt
    // per SQL: der Import hat die Sitzungen (Cookies) beendet.
    await sql`update studio_topics set notes = 'nach Import' where id = ${topicId}`;
    const [{ n }] = await sql<{ n: number }[]>`select count(*)::int as n from studio_topic_history`;
    expect(n).toBe(historyBefore + 1);
  });

  it('Wiederherstellen ueber die API: nur angemeldet, nie ohne den eigenen Admin', async () => {
    const login = await call('POST', '/api/auth/login', { body: { email: PATRICK, password: 'ein-sehr-langes-passwort' } });
    cookies[PATRICK] = (login.res.headers.get('set-cookie') ?? '').split(';')[0];
    const tables: Record<string, unknown[]> = {};
    for (const t of BACKUP_TABLES) tables[t] = (await call('GET', `/api/admin/backup/${t}`, { as: PATRICK })).json as unknown as unknown[];
    const backup = { format: BACKUP_FORMAT, version: BACKUP_VERSION, created_at: new Date().toISOString(), source: 'test', row_counts: {}, tables };

    expect((await call('POST', '/api/admin/import', { body: { backup, replace: true } })).status).toBe(401);
    const foreign = { ...backup, tables: { ...tables, admin_users: [] } };
    expect((await call('POST', '/api/admin/import', { as: PATRICK, body: { backup: foreign, replace: true } })).status).toBe(400);
    expect((await call('POST', '/api/admin/import', { as: PATRICK, body: { backup, replace: false } })).status).toBe(400);
    expect((await call('POST', '/api/admin/import', { as: PATRICK, body: { backup, replace: true } })).status).toBe(200);
    // Danach ist die Sitzung beendet
    expect((await call('GET', '/api/admin/studio/me', { as: PATRICK })).status).toBe(401);
  });

  it('Altes Backup ohne Studio-Tabellen laesst das Studio stehen', async () => {
    const old = { format: BACKUP_FORMAT, version: BACKUP_VERSION, created_at: new Date().toISOString(), source: 'alt', row_counts: {}, tables: {} as Record<string, unknown[]> };
    for (const t of BACKUP_TABLES) if (!t.startsWith('studio_')) old.tables[t] = [];
    old.tables.admin_users = [];
    await importBackup(database, old, { replace: true });
    const [{ n }] = await sql<{ n: number }[]>`select count(*)::int as n from studio_topics`;
    expect(n).toBe(1);
  });
});
