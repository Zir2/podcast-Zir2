// Übergabe-Ziel Postiz (selbst gehostet): reine Hilfsfunktionen ohne Netzwerk.
// Der Server (server/api/studio.ts) ruft damit die öffentliche Postiz-API auf.
// Belegte Feldnamen und Pflichtfelder: specs/studio-postiz/plan.md, Abschnitt T2
// (docs.postiz.com/public-api, Stand 17.12.2026).
//
// Läuft ohne Build in Node (Type Stripping): nur Typ-Syntax, Imports mit .ts.

import type { WebhookSocialPlatform } from './studioSocialWebhook.ts';

export const POSTIZ_TARGET = 'postiz';

/** Ein Kanal aus GET /public/v1/integrations (nur die Felder, die das Studio braucht). */
export interface PostizIntegration {
  id: string;
  name: string;
  identifier: string;
  disabled?: boolean;
}

/** Postiz-Kanaltypen je Studio-Plattform, in der Reihenfolge, in der gesucht wird. */
export const POSTIZ_IDENTIFIERS: Record<WebhookSocialPlatform, string[]> = {
  tiktok: ['tiktok'],
  instagram: ['instagram', 'instagram-standalone'],
  facebook: ['facebook'],
  youtube_shorts: ['youtube'],
  linkedin: ['linkedin-page', 'linkedin'],
  x: ['x'],
};

/** Plattformen, für die Postiz laut Anbieter-Regeln ein Video/Bild verlangt. */
export const POSTIZ_NEEDS_MEDIA = new Set<WebhookSocialPlatform>(['tiktok', 'instagram', 'youtube_shorts']);

/** Liest die Antwort von GET /integrations tolerant (Array auf oberster Ebene). */
export function parseIntegrations(raw: unknown): PostizIntegration[] {
  if (!Array.isArray(raw)) return [];
  const list: PostizIntegration[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    if (typeof o.id !== 'string' || typeof o.identifier !== 'string') continue;
    list.push({
      id: o.id,
      name: typeof o.name === 'string' ? o.name : o.identifier,
      identifier: o.identifier,
      disabled: o.disabled === true,
    });
  }
  return list;
}

/** Sucht den verbundenen, aktiven Postiz-Kanal für eine Studio-Plattform; null, wenn keiner passt. */
export function matchIntegration(
  platform: WebhookSocialPlatform,
  integrations: PostizIntegration[]
): PostizIntegration | null {
  for (const identifier of POSTIZ_IDENTIFIERS[platform] ?? []) {
    const hit = integrations.find((i) => i.identifier === identifier && !i.disabled);
    if (hit) return hit;
  }
  return null;
}

const DRIVE_HOSTS = new Set(['drive.google.com', 'docs.google.com']);
const DRIVE_ID = /^[A-Za-z0-9_-]{10,}$/;

/**
 * Macht aus einem Google-Drive-Freigabelink die Direkt-Ladeadresse.
 * Andere Adressen liefern null – der Server lädt nie beliebige URLs.
 */
export function driveDownloadUrl(shareUrl: string | null | undefined): string | null {
  if (!shareUrl) return null;
  let url: URL;
  try {
    url = new URL(shareUrl.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || !DRIVE_HOSTS.has(url.hostname)) return null;
  const fromPath = url.pathname.match(/\/file\/d\/([^/]+)/)?.[1];
  const id = fromPath ?? url.searchParams.get('id');
  if (!id || !DRIVE_ID.test(id)) return null;
  return `https://drive.google.com/uc?export=download&id=${id}`;
}

function berlinOffsetMinutes(at: Date): number {
  const part = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Berlin', timeZoneName: 'shortOffset' })
    .formatToParts(at)
    .find((p) => p.type === 'timeZoneName')?.value ?? 'GMT+1';
  const m = part.match(/GMT([+-])(\d{1,2})(?::(\d{2}))?/);
  if (!m) return 60;
  const sign = m[1] === '-' ? -1 : 1;
  return sign * (Number(m[2]) * 60 + Number(m[3] ?? 0));
}

/**
 * Termin für Postiz als ISO-Zeit in UTC: 10:00 Uhr deutscher Zeit am geplanten Tag.
 * Ohne (gültiges) Datum: morgen 10:00 Uhr. Ein Entwurf wird in Postiz ohnehin noch eingeplant.
 */
export function postizDateFor(scheduledDate: string | null | undefined, now: Date = new Date()): string {
  let y: number, m: number, d: number;
  if (scheduledDate && /^\d{4}-\d{2}-\d{2}$/.test(scheduledDate)) {
    [y, m, d] = scheduledDate.split('-').map(Number);
  } else {
    const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    [y, m, d] = [tomorrow.getUTCFullYear(), tomorrow.getUTCMonth() + 1, tomorrow.getUTCDate()];
  }
  const localTen = Date.UTC(y, m - 1, d, 10, 0, 0);
  const offset = berlinOffsetMinutes(new Date(localTen));
  return new Date(localTen - offset * 60 * 1000).toISOString();
}

/** Pflicht-Einstellungen je Kanaltyp (siehe plan.md T2). */
export function postizSettings(identifier: string, title: string): Record<string, unknown> {
  switch (identifier) {
    case 'x':
      return { __type: 'x', who_can_reply_post: 'everyone' };
    case 'instagram':
    case 'instagram-standalone':
      return { __type: identifier, post_type: 'post' };
    case 'youtube':
      return { __type: 'youtube', title: (title.trim() || 'Zukunft ist relativ').slice(0, 100), type: 'public' };
    case 'tiktok':
      return {
        __type: 'tiktok',
        privacy_level: 'PUBLIC_TO_EVERYONE',
        duet: false,
        stitch: false,
        comment: true,
        autoAddMusic: 'no',
        brand_content_toggle: false,
        brand_organic_toggle: false,
        content_posting_method: 'DIRECT_POST',
      };
    default:
      return { __type: identifier };
  }
}

export interface PostizMedia {
  id: string;
  path: string;
}

/** Body für POST /public/v1/posts: immer ein Entwurf, nie sofort veröffentlicht. */
export function buildPostizDraft(args: {
  integration: PostizIntegration;
  content: string;
  title: string;
  scheduledDate: string | null;
  media: PostizMedia | null;
  now?: Date;
}) {
  return {
    type: 'draft' as const,
    date: postizDateFor(args.scheduledDate, args.now),
    shortLink: false,
    tags: [] as unknown[],
    posts: [
      {
        integration: { id: args.integration.id },
        value: [{ content: args.content, image: args.media ? [{ id: args.media.id, path: args.media.path }] : [] }],
        settings: postizSettings(args.integration.identifier, args.title),
      },
    ],
  };
}

/** Liest die Postiz-ID aus der Antwort von POST /posts ([{ postId, integration }]). */
export function parseCreatedPostId(raw: unknown): string | null {
  const first = Array.isArray(raw) ? raw[0] : raw;
  if (!first || typeof first !== 'object') return null;
  const o = first as Record<string, unknown>;
  const id = o.postId ?? o.id;
  return typeof id === 'string' && id ? id : null;
}

/** Liest { id, path } aus der Antwort von POST /upload. */
export function parseUpload(raw: unknown): PostizMedia | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  return typeof o.id === 'string' && typeof o.path === 'string' ? { id: o.id, path: o.path } : null;
}
