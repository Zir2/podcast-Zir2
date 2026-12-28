// Rückmeldung „gepostet“ aus Postiz und Stella ins Studio.
// Reine Logik ohne Netz und Datenbank, damit sie sich ohne Server testen lässt.
// Grundsatz: Die Rückmeldung setzt nur nach vorn (auf „veröffentlicht“) und
// überschreibt nie einen Link, den jemand im Studio schon eingetragen hat.

export interface PublishedInfo {
  /** true = auf der Plattform erschienen */
  published: boolean;
  /** Link zum Beitrag auf der Plattform, falls bekannt */
  url: string | null;
  /** Zeitpunkt der Veröffentlichung, falls bekannt (ISO) */
  at: string | null;
  /** Fehlertext des Werkzeugs (z. B. Postiz-Status ERROR) */
  error: string | null;
}

const httpUrl = (v: unknown): string | null =>
  typeof v === 'string' && /^https?:\/\//i.test(v.trim()) ? v.trim() : null;

/**
 * Postiz `GET /public/v1/posts?startDate&endDate` → { posts: [{ id, state, releaseURL, publishDate, error }] }.
 * state: QUEUE | PUBLISHED | ERROR | DRAFT (laut Postiz-Doku).
 */
export function parsePostizPosts(json: unknown): Map<string, PublishedInfo> {
  const out = new Map<string, PublishedInfo>();
  const list = json && typeof json === 'object' ? (json as { posts?: unknown }).posts : null;
  if (!Array.isArray(list)) return out;
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    if (typeof o.id !== 'string' || !o.id) continue;
    const state = typeof o.state === 'string' ? o.state.toUpperCase() : '';
    out.set(o.id, {
      published: state === 'PUBLISHED',
      url: httpUrl(o.releaseURL),
      at: typeof o.publishDate === 'string' ? o.publishDate : null,
      error: state === 'ERROR' ? (typeof o.error === 'string' && o.error.trim() ? o.error.trim() : 'Veröffentlichen fehlgeschlagen.') : null,
    });
  }
  return out;
}

/** Zeitraum für die Postiz-Abfrage: ab einem Tag vor der ersten Übergabe bis morgen. */
export function postizWindow(handoffDates: string[], now = new Date()): { startDate: string; endDate: string } {
  const day = 24 * 60 * 60 * 1000;
  const times = handoffDates.map((d) => Date.parse(d)).filter((t) => !Number.isNaN(t));
  const start = new Date((times.length ? Math.min(...times) : now.getTime()) - day);
  const end = new Date(now.getTime() + day);
  return { startDate: start.toISOString(), endDate: end.toISOString() };
}

/**
 * Stella: Posting-Log eines Beitrags (`GET …/posts/:id/publications`) plus dessen Status.
 * Gepostet = mindestens ein Eintrag im Posting-Log, oder der Beitrag steht in Stella auf „published“.
 */
export function stellaPublishedInfo(
  publications: { published_at?: unknown; url?: unknown }[],
  stellaStatus: string | null,
): PublishedInfo {
  const sorted = [...publications].sort((a, b) => String(a.published_at ?? '').localeCompare(String(b.published_at ?? '')));
  const withUrl = sorted.find((p) => httpUrl(p.url));
  const first = sorted[0];
  return {
    published: sorted.length > 0 || stellaStatus === 'published',
    url: withUrl ? httpUrl(withUrl.url) : null,
    at: first && typeof first.published_at === 'string' ? first.published_at : null,
    error: null,
  };
}

export interface StudioPostState {
  status: string;
  published_url: string | null;
}

/** Was am Studio-Beitrag zu ändern ist - oder null, wenn nichts. */
export function publishedPatch(post: StudioPostState, info: PublishedInfo | undefined): { status: 'veroeffentlicht'; published_url: string | null } | null {
  if (!info || !info.published) return null;
  const hasUrl = !!post.published_url?.trim();
  const url = hasUrl ? post.published_url : info.url;
  if (post.status === 'veroeffentlicht' && (hasUrl || !info.url)) return null;
  return { status: 'veroeffentlicht', published_url: url ?? null };
}
