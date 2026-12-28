/**
 * Stella, Etappe 1: Migration, Health, Login, Herkunftspruefung, Projekte.
 * Eigene Datenbank "stella_kern_test" im lokalen Docker-Postgres, danach geloescht.
 * Ohne Postgres uebersprungen (lokal: npm run db:up).
 */
import { resolve } from 'node:path';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hashPassword } from '../server/auth.ts';
import { createDb, type Sql } from '../server/db.ts';
import { createStellaApp } from '../stella/server/app.ts';
import { migrate } from '../stella/server/migrate.ts';

const BASE_URL = process.env.TEST_DATABASE_URL ?? 'postgres://zir:zir@localhost:54329/zir';
const TEST_DB = 'stella_kern_test';
const DIR = resolve('stella/db/migrations');

let available = false;
try {
  const probe = postgres(BASE_URL, { max: 1, connect_timeout: 2, onnotice: () => {} });
  await probe`select 1`;
  await probe.unsafe(`drop database if exists ${TEST_DB} with (force)`);
  await probe.unsafe(`create database ${TEST_DB}`);
  await probe.end();
  available = true;
} catch (e) {
  console.warn(`Stella-Test übersprungen: kein Postgres unter ${BASE_URL} (${(e as Error).message}).`);
}

const testUrl = (() => {
  const u = new URL(BASE_URL);
  u.pathname = `/${TEST_DB}`;
  return u.toString();
})();

const OWNER = 'besitzer@test.invalid';
const PASSWORD = 'ein-langes-test-passwort';

let sql: Sql;
let app: ReturnType<typeof createStellaApp>;
let cookie = '';

async function call(path: string, method = 'GET', body?: unknown, extra: Record<string, string> = {}) {
  const res = await app.request(`http://localhost${path}`, {
    method,
    headers: { Cookie: cookie, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...extra },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, data: text ? JSON.parse(text) : null, headers: res.headers };
}

describe.skipIf(!available)('Stella Etappe 1', () => {
  beforeAll(async () => {
    sql = createDb(testUrl);
    await migrate(sql, () => {}, DIR);
    await sql`insert into users (email, password_hash) values (${OWNER}, ${await hashPassword(PASSWORD)})`;
    app = createStellaApp({ sql, staticDir: null, log: () => {} });
  });

  afterAll(async () => {
    await sql?.end({ timeout: 5 });
    const admin = postgres(BASE_URL, { max: 1, onnotice: () => {} });
    await admin.unsafe(`drop database if exists ${TEST_DB} with (force)`);
    await admin.end();
  });

  it('Migration ist wiederholbar und legt die Kerntabellen an', async () => {
    expect(await migrate(sql, () => {}, DIR)).toEqual([]);
    const tables = await sql<{ t: string }[]>`select table_name as t from information_schema.tables where table_schema = 'public'`;
    const names = tables.map((r) => r.t);
    for (const t of ['users', 'sessions', 'audit_events', 'projects', 'schema_migrations']) expect(names).toContain(t);
  });

  it('Health antwortet ohne Anmeldung und ohne Datenbank', async () => {
    const offline = createStellaApp({ sql: null as unknown as Sql, staticDir: null, log: () => {} });
    const res = await offline.request('http://localhost/api/health');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, service: 'stella' });
    expect(res.headers.get('x-robots-tag')).toContain('noindex');
  });

  it('ohne Anmeldung kein Zugriff, keine Registrierung', async () => {
    expect((await call('/api/projects')).status).toBe(401);
    expect((await call('/api/auth/register', 'POST', { email: 'x@y.z', password: 'abcdefghijklmn' })).status).toBe(404);
    expect((await call('/api/auth/me')).data).toEqual({ user: null });
  });

  it('falsches Passwort 401, richtiges setzt ein HttpOnly-Cookie', async () => {
    expect((await call('/api/auth/login', 'POST', { email: OWNER, password: 'falsch-falsch-falsch' })).status).toBe(401);
    const ok = await call('/api/auth/login', 'POST', { email: OWNER.toUpperCase(), password: PASSWORD });
    expect(ok.status).toBe(200);
    const setCookie = ok.headers.get('set-cookie') ?? '';
    expect(setCookie).toMatch(/stella_session=/);
    expect(setCookie).toMatch(/HttpOnly/i);
    cookie = setCookie.split(';')[0];
    expect((await call('/api/auth/me')).data).toEqual({ user: { email: OWNER } });
    // In der Datenbank steht nur der Hash
    const [s] = await sql<{ token_hash: string }[]>`select token_hash from sessions limit 1`;
    expect(cookie).not.toContain(s.token_hash);
  });

  it('Schreibzugriff von fremder Seite wird abgelehnt', async () => {
    const r = await call('/api/projects', 'POST', { name: 'X', type: 'brand' }, { Origin: 'https://boese.example' });
    expect(r.status).toBe(403);
  });

  it('Projekt anlegen, Typ bleibt unveränderlich, Audit wird geschrieben', async () => {
    const created = await call('/api/projects', 'POST', { name: 'Zukunft ist relativ', type: 'brand' });
    expect(created.status).toBe(201);
    const id = created.data.project.id;
    expect(created.data.project).toMatchObject({ type: 'brand', approval_required: false });

    expect((await call('/api/projects', 'POST', { name: 'X', type: 'falsch' })).status).toBe(400);
    const change = await call(`/api/projects/${id}`, 'PATCH', { type: 'avatar' });
    expect(change.status).toBe(409);
    expect(change.data.error).toMatch(/nicht mehr geändert/);
    // Auch direkt in der Datenbank verhindert (Trigger)
    await expect(sql`update projects set type = 'avatar' where id = ${id}`).rejects.toThrow(/nicht mehr geaendert/);

    const renamed = await call(`/api/projects/${id}`, 'PATCH', { name: 'ZiR', approval_required: true });
    expect(renamed.data.project).toMatchObject({ name: 'ZiR', approval_required: true, type: 'brand' });
    expect((await call('/api/projects')).data.projects).toHaveLength(1);

    const events = await sql<{ action: string }[]>`select action from audit_events where entity = 'project' order by created_at`;
    expect(events.map((e) => e.action)).toEqual(['create', 'update']);
  });

  it('fremde und kaputte IDs: 404 bzw. 400', async () => {
    expect((await call('/api/projects/00000000-0000-0000-0000-000000000000')).status).toBe(404);
    expect((await call('/api/projects/kaputt')).status).toBe(400);
  });

  it('Abmelden beendet die Sitzung', async () => {
    expect((await call('/api/auth/logout', 'POST', {})).status).toBe(200);
    expect((await call('/api/projects')).status).toBe(401);
  });
});
