/**
 * Kleiner Client fuer die Stella-API - ohne Abhaengigkeiten, damit ihn das Haupt-Repo
 * gegen die echte Stella-App testen kann (tests/stella-mcp.test.ts).
 * Die Werkzeuge in index.ts sind nur duenne Huellen darum.
 */

export type Row = Record<string, unknown>;

/** Einfache KEY=WERT-Datei lesen (wie tools/mcp-studio). */
export function parseEnv(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return out;
}

/** Nur mitgeschickte Felder uebernehmen (undefined faellt weg, null leert). */
export function defined(input: Row): Row {
  return Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined));
}

export interface ClientOptions {
  baseUrl: string;
  token: string;
  fetchFn?: typeof fetch;
}

export class StellaError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function createClient({ baseUrl, token, fetchFn = fetch }: ClientOptions) {
  const base = baseUrl.replace(/\/+$/, '');

  async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
    if (!base || !token) throw new StellaError(0, 'STELLA_URL und STELLA_TOKEN fehlen (siehe stella/mcp/README.md).');
    const res = await fetchFn(`${base}/api${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    let json: unknown = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    if (!res.ok) throw new StellaError(res.status, (json as { error?: string } | null)?.error ?? `HTTP ${res.status}`);
    return json as T;
  }

  const p = (projectId: string) => `/projects/${encodeURIComponent(projectId)}`;
  const qs = (params: Record<string, string | undefined>) => {
    const s = new URLSearchParams(Object.entries(params).filter((e): e is [string, string] => !!e[1])).toString();
    return s ? `?${s}` : '';
  };

  return {
    // --- Kontext ---
    listProjects: () => call<{ projects: Row[] }>('GET', '/projects').then((r) => r.projects),
    listCampaigns: (projectId: string, externalRef?: string) =>
      call<{ campaigns: Row[] }>('GET', `${p(projectId)}/campaigns${qs({ external_ref: externalRef })}`).then((r) => r.campaigns),
    createCampaign: (projectId: string, fields: Row) =>
      call<{ campaign: Row }>('POST', `${p(projectId)}/campaigns`, defined(fields)).then((r) => r.campaign),
    listChannels: (projectId: string) => call<{ channels: Row[] }>('GET', `${p(projectId)}/channels`).then((r) => r.channels),

    // --- Medien (nur Links, Stella speichert keine Dateien) ---
    addAsset: (projectId: string, fields: Row) =>
      call<{ asset: Row; replaced: boolean }>('POST', `${p(projectId)}/assets`, defined(fields)),
    searchAssets: (projectId: string, filter: { q?: string; tag?: string; campaign_id?: string; creative?: string }) =>
      call<{ assets: Row[] }>('GET', `${p(projectId)}/assets${qs(filter)}`).then((r) => r.assets),
    getAsset: (projectId: string, assetId: string) =>
      call<{ asset: Row }>('GET', `${p(projectId)}/assets/${encodeURIComponent(assetId)}`).then((r) => r.asset),
    updateAsset: (projectId: string, assetId: string, fields: Row) =>
      call<{ asset: Row }>('PATCH', `${p(projectId)}/assets/${encodeURIComponent(assetId)}`, defined(fields)).then((r) => r.asset),
    setCaption: (projectId: string, assetId: string, text: string, hashtags: string) =>
      call<{ asset: Row }>('PUT', `${p(projectId)}/assets/${encodeURIComponent(assetId)}/caption`, { text, hashtags }).then((r) => r.asset),
    deleteAsset: (projectId: string, assetId: string) =>
      call<{ ok: boolean }>('DELETE', `${p(projectId)}/assets/${encodeURIComponent(assetId)}`),

    // --- Beitraege und Posting-Log ---
    listPosts: (projectId: string, filter: { campaign_id?: string; channel_id?: string; from?: string; to?: string; external_ref?: string }) =>
      call<{ posts: Row[] }>('GET', `${p(projectId)}/posts${qs(filter)}`).then((r) => r.posts),
    createPost: (projectId: string, fields: Row) =>
      call<{ post: Row }>('POST', `${p(projectId)}/posts`, defined(fields)).then((r) => r.post),
    updatePost: (projectId: string, postId: string, fields: Row) =>
      call<{ post: Row }>('PATCH', `${p(projectId)}/posts/${encodeURIComponent(postId)}`, defined(fields)).then((r) => r.post),
    attachAsset: (projectId: string, postId: string, assetId: string) =>
      call<{ items: Row[] }>('POST', `${p(projectId)}/posts/${encodeURIComponent(postId)}/assets`, { asset_id: assetId }).then((r) => r.items),
    listPublications: (projectId: string, postId: string) =>
      call<{ publications: Row[] }>('GET', `${p(projectId)}/posts/${encodeURIComponent(postId)}/publications`).then((r) => r.publications),
    logPublication: (projectId: string, postId: string, fields: Row) =>
      call<{ publication: Row; post: Row }>('POST', `${p(projectId)}/posts/${encodeURIComponent(postId)}/publications`, defined(fields)),
    removePublication: (projectId: string, postId: string, publicationId: string) =>
      call<{ ok: boolean }>('DELETE', `${p(projectId)}/posts/${encodeURIComponent(postId)}/publications/${encodeURIComponent(publicationId)}`),
  };
}

export type StellaClient = ReturnType<typeof createClient>;

/** Kurzform fuer Listen, damit die KI nicht in Feldern ertrinkt. */
export function assetSummary(a: Row): Row {
  return {
    id: a.id, title: a.title, url: a.url, campaign_id: a.campaign_id, creative: a.creative, length_s: a.length_s,
    locale: a.locale, format: a.format, tags: a.tags, source: a.source, caption: a.caption_text || undefined, used_in_posts: a.post_count,
  };
}

export function postSummary(x: Row): Row {
  return {
    id: x.id, title: x.title, body: x.body, hashtags: x.hashtags, status: x.status, scheduled_at: x.scheduled_at,
    campaign_id: x.campaign_id, channel_id: x.channel_id, platform: x.target_channel, external_ref: x.external_ref || undefined,
  };
}

/** Varianten-Matrix als Text: je Konzept Sprachen x Laengen. */
export function variantTable(assets: Row[]): string {
  const byConcept = new Map<string, Row[]>();
  for (const a of assets) {
    if (typeof a.creative !== 'string' || !a.creative) continue;
    const key = `${a.campaign_id}|${a.creative}`;
    byConcept.set(key, [...(byConcept.get(key) ?? []), a]);
  }
  const blocks: string[] = [];
  for (const rows of byConcept.values()) {
    const lengths = [...new Set(rows.map((r) => Number(r.length_s)))].sort((x, y) => x - y);
    const locales = [...new Set(rows.map((r) => String(r.locale)))].sort();
    const head = `Konzept ${rows[0].creative} (Kampagne ${rows[0].campaign_id})${rows[0].title ? ` – ${rows[0].title}` : ''}`;
    const lines = locales.map((loc) => `${loc}: ${lengths.map((len) => {
      const hit = rows.find((r) => r.locale === loc && Number(r.length_s) === len);
      return `${len}s ${hit ? `✓ ${hit.id}` : '–'}`;
    }).join(' | ')}`);
    blocks.push([head, ...lines].join('\n'));
  }
  return blocks.join('\n\n') || 'Keine Varianten gefunden.';
}
