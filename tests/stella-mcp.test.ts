/**
 * Stella, Etappe 6: Claude-Connector „stella“ (stella/mcp).
 * 1. Client-Logik ohne Datenbank.
 * 2. Client gegen die echte Stella-App (eigene Datenbank "stella_mcp_test").
 * 3. Ende-zu-Ende: der gebaute Connector wird wie von Claude ueber stdio gestartet –
 *    nur wenn stella/mcp gebaut ist (npm install && npm run build dort).
 */
import { existsSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { serve, type ServerType } from '@hono/node-server';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hashPassword } from '../server/auth.ts';
import { createDb, type Sql } from '../server/db.ts';
import { createStellaApp } from '../stella/server/app.ts';
import { issueToken } from '../stella/server/auth.ts';
import { migrate } from '../stella/server/migrate.ts';
import { createClient, defined, parseEnv, variantTable } from '../stella/mcp/src/client.ts';

describe('Stella-Connector: Hilfen', () => {
  it('liest .env, lässt undefined weg, null bleibt', () => {
    expect(parseEnv('STELLA_URL = "http://x"\n# Kommentar\nSTELLA_TOKEN=abc')).toEqual({ STELLA_URL: 'http://x', STELLA_TOKEN: 'abc' });
    expect(defined({ a: 1, b: undefined, c: null })).toEqual({ a: 1, c: null });
  });

  it('Varianten-Tabelle: Sprachen × Längen, Lücken sichtbar', () => {
    const t = variantTable([
      { id: 'a1', campaign_id: 'k', creative: 'clip-1', length_s: 30, locale: 'de', title: 'Hook' },
      { id: 'a2', campaign_id: 'k', creative: 'clip-1', length_s: 60, locale: 'en', title: 'Hook' },
      { id: 'a3', campaign_id: null, creative: null, length_s: null, locale: null, title: 'Cover' },
    ]);
    expect(t).toContain('Konzept clip-1');
    expect(t).toContain('de: 30s ✓ a1 | 60s –');
    expect(t).toContain('en: 30s – | 60s ✓ a2');
    expect(variantTable([])).toBe('Keine Varianten gefunden.');
  });

  it('ohne Adresse oder Schlüssel: klarer Fehler', async () => {
    await expect(createClient({ baseUrl: '', token: '' }).listProjects()).rejects.toThrow(/STELLA_URL und STELLA_TOKEN/);
  });
});

const BASE_URL = process.env.TEST_DATABASE_URL ?? 'postgres://zir:zir@localhost:54329/zir';
const TEST_DB = 'stella_mcp_test';

let available = false;
try {
  const probe = postgres(BASE_URL, { max: 1, connect_timeout: 2, onnotice: () => {} });
  await probe`select 1`;
  await probe.unsafe(`drop database if exists ${TEST_DB} with (force)`);
  await probe.unsafe(`create database ${TEST_DB}`);
  await probe.end();
  available = true;
} catch (e) {
  console.warn(`Stella-Connector-Test übersprungen: kein Postgres (${(e as Error).message}).`);
}

const testUrl = (() => {
  const u = new URL(BASE_URL);
  u.pathname = `/${TEST_DB}`;
  return u.toString();
})();

const MCP_DIST = resolve('stella/mcp/dist/index.js');
const MCP_SDK = resolve('stella/mcp/node_modules/@modelcontextprotocol/sdk/dist/esm/client/index.js');
const built = existsSync(MCP_DIST) && existsSync(MCP_SDK);

describe.skipIf(!available)('Stella-Connector gegen die echte App', () => {
  let sql: Sql;
  let app: ReturnType<typeof createStellaApp>;
  let ownerToken = '';
  let projectToken = '';
  let pid = '';
  let other = '';
  let camp = '';
  let tiktok = '';
  let server: ServerType | null = null;
  let baseUrl = '';

  const client = (token: string) => createClient({
    baseUrl: 'http://localhost',
    token,
    fetchFn: ((url: string, init?: RequestInit) => app.request(url, init)) as unknown as typeof fetch,
  });

  beforeAll(async () => {
    sql = createDb(testUrl);
    await migrate(sql, () => {}, resolve('stella/db/migrations'));
    const [user] = await sql<{ id: string }[]>`
      insert into users (email, password_hash) values ('c@test.invalid', ${await hashPassword('ein-langes-passwort')}) returning id
    `;
    app = createStellaApp({ sql, staticDir: null, log: () => {} });
    const [proj] = await sql<{ id: string }[]>`insert into projects (owner_id, name, type) values (${user.id}, 'ZiR', 'brand') returning id`;
    const [proj2] = await sql<{ id: string }[]>`insert into projects (owner_id, name, type) values (${user.id}, 'Anders', 'avatar') returning id`;
    pid = proj.id;
    other = proj2.id;
    ownerToken = (await issueToken(sql, user.id, 'Connector', null)).token;
    projectToken = (await issueToken(sql, user.id, 'Render', pid)).token;
    const owner = client(ownerToken);
    camp = String((await owner.createCampaign(pid, { name: 'Folge #33', external_ref: 'zir-topic:33' })).id);
    const [ch] = await sql<{ id: string }[]>`insert into channels (project_id, platform, name) values (${pid}, 'tiktok', 'ZiR TikTok') returning id`;
    tiktok = ch.id;
    server = serve({ fetch: app.fetch, port: 0, hostname: '127.0.0.1' });
    await new Promise((r) => server!.once('listening', r));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise((r) => (server ? server.close(r) : r(null)));
    await sql?.end({ timeout: 5 });
    const admin = postgres(BASE_URL, { max: 1, onnotice: () => {} });
    await admin.unsafe(`drop database if exists ${TEST_DB} with (force)`);
    await admin.end();
  });

  it('Kontext: Projekte (Projektschlüssel sieht nur seins), Kampagne über external_ref', async () => {
    expect((await client(ownerToken).listProjects()).map((x) => x.name)).toEqual(['ZiR', 'Anders']);
    expect((await client(projectToken).listProjects()).map((x) => x.name)).toEqual(['ZiR']);
    expect((await client(projectToken).listCampaigns(pid, 'zir-topic:33')).map((k) => k.id)).toEqual([camp]);
    await expect(client(projectToken).listCampaigns(other)).rejects.toMatchObject({ status: 403 });
    await expect(client('stella_falsch').listProjects()).rejects.toMatchObject({ status: 401 });
  });

  it('Varianten mit dem Projektschlüssel: eintragen, ersetzen, Caption, suchen', async () => {
    const c = client(projectToken);
    const v = { campaign_id: camp, creative: 'clip-1', length_s: 30, locale: 'de', title: 'Hook', source: 'external_render' };
    const first = await c.addAsset(pid, { ...v, url: 'https://drive.google.com/a' });
    expect(first.replaced).toBe(false);
    const again = await c.addAsset(pid, { ...v, url: 'https://drive.google.com/b' });
    expect(again.replaced).toBe(true);
    expect(again.asset).toMatchObject({ id: first.asset.id, url: 'https://drive.google.com/b' });
    await expect(c.addAsset(pid, { creative: 'clip-2', url: 'https://drive.google.com/c' })).rejects.toMatchObject({ status: 409 });
    const withCaption = await c.setCaption(pid, String(first.asset.id), 'Caption DE', '#ki');
    expect(withCaption).toMatchObject({ caption_text: 'Caption DE', caption_hashtags: '#ki' });
    expect((await c.searchAssets(pid, { q: 'Caption DE' })).map((a) => a.id)).toEqual([first.asset.id]);
  });

  it('Beitrag planen, Medium anhängen, Posting-Log ohne geratenen Zeitpunkt, je Kanal einmal', async () => {
    const c = client(projectToken);
    const [asset] = await c.searchAssets(pid, { creative: 'clip-1' });
    const post = await c.createPost(pid, { body: 'Text', title: 'Hook', campaign_id: camp, channel_id: tiktok, status: 'draft', target_channel: undefined });
    const items = await c.attachAsset(pid, String(post.id), String(asset.id));
    expect(items[0]).toMatchObject({ caption: 'Caption DE\n\n#ki' });
    await expect(c.logPublication(pid, String(post.id), { channel_id: tiktok })).rejects.toThrow(/Zeitpunkt/);
    const logged = await c.logPublication(pid, String(post.id), { channel_id: tiktok, published_at: '2027-01-05T12:00:00Z', set_published: true });
    expect(logged.post.status).toBe('published');
    await expect(c.logPublication(pid, String(post.id), { channel_id: tiktok, published_at: '2027-01-05T13:00:00Z' })).rejects.toMatchObject({ status: 409 });
    await c.removePublication(pid, String(post.id), String(logged.publication.id));
    expect(await c.listPublications(pid, String(post.id))).toHaveLength(0);
    const updated = await c.updatePost(pid, String(post.id), { status: 'draft', scheduled_at: null });
    expect(updated).toMatchObject({ status: 'draft', scheduled_at: null });
  });

  it.skipIf(!built)('Ende-zu-Ende: gebauter Connector über stdio, 16 Werkzeuge', async () => {
    const { Client } = await import(pathToFileURL(MCP_SDK).href);
    const { StdioClientTransport } = await import(pathToFileURL(resolve('stella/mcp/node_modules/@modelcontextprotocol/sdk/dist/esm/client/stdio.js')).href);
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [MCP_DIST],
      env: { ...process.env, STELLA_URL: baseUrl, STELLA_TOKEN: ownerToken } as Record<string, string>,
      stderr: 'ignore',
    });
    const mcp = new Client({ name: 'test', version: '1.0.0' });
    await mcp.connect(transport);
    try {
      const { tools } = await mcp.listTools();
      expect(tools.map((t: { name: string }) => t.name).sort()).toEqual([
        'stella_create_campaign', 'stella_delete_variant', 'stella_list_campaigns', 'stella_list_channels',
        'stella_list_posts', 'stella_list_projects', 'stella_list_variants', 'stella_log_post',
        'stella_log_publication', 'stella_remove_publication', 'stella_search_assets', 'stella_set_caption',
        'stella_update_asset', 'stella_update_post', 'stella_upload_asset', 'stella_upload_variant',
      ]);
      const textOf = (r: { content: { text: string }[] }) => r.content[0].text;
      expect(textOf(await mcp.callTool({ name: 'stella_list_projects', arguments: {} }))).toContain('"name": "ZiR"');
      const variant = { project_id: pid, campaign_id: camp, creative: 'clip-9', length_s: 45, locale: 'en' };
      const v1 = JSON.parse(textOf(await mcp.callTool({ name: 'stella_upload_variant', arguments: { ...variant, url: 'https://drive.google.com/x1' } })));
      const v2 = JSON.parse(textOf(await mcp.callTool({ name: 'stella_upload_variant', arguments: { ...variant, url: 'https://drive.google.com/x2' } })));
      expect(v1.replaced).toBe(false);
      expect(v2).toMatchObject({ replaced: true, asset: { id: v1.asset.id, url: 'https://drive.google.com/x2', source: 'external_render' } });
      expect(textOf(await mcp.callTool({ name: 'stella_list_variants', arguments: { project_id: pid, creative: 'clip-9' } }))).toContain(`45s ✓ ${v1.asset.id}`);
      const single = JSON.parse(textOf(await mcp.callTool({ name: 'stella_upload_asset', arguments: { project_id: pid, url: 'https://drive.google.com/cover' } })));
      const refused = await mcp.callTool({ name: 'stella_delete_variant', arguments: { project_id: pid, asset_id: single.id } });
      expect(refused.isError).toBe(true);
      expect(textOf(refused)).toMatch(/keine Variante/);
      const post = JSON.parse(textOf(await mcp.callTool({ name: 'stella_log_post', arguments: { project_id: pid, body: 'Hallo', channel_id: tiktok, asset_ids: [v1.asset.id] } })));
      expect(post.attached_assets).toEqual([v1.asset.id]);
      // Zeitpunkt ist Pflicht - fehlt er, lehnt schon das Werkzeug ab.
      const noTime = await mcp.callTool({ name: 'stella_log_publication', arguments: { project_id: pid, post_id: post.post.id, channel_id: tiktok } });
      expect(noTime.isError).toBe(true);
      const deleted = await mcp.callTool({ name: 'stella_delete_variant', arguments: { project_id: pid, asset_id: v1.asset.id } });
      expect(textOf(deleted)).toMatch(/clip-9 · en · 45s gelöscht/);
    } finally {
      await mcp.close();
    }
  });
});
