// Offene Schnittstelle fuer die gebuendelte Social-Media-Veroeffentlichung
// (z. B. n8n-Webhook oder Postiz-Adapter auf Coolify).
//
// Läuft ohne Build in Node (Type Stripping): nur Typ-Syntax, Imports mit .ts.

export const SOCIAL_WEBHOOK_SCHEMA = 'zir.social.publish.v1';

export type WebhookSocialPlatform = 'tiktok' | 'instagram' | 'facebook' | 'youtube_shorts' | 'linkedin' | 'x';
export type WebhookSocialStatus = 'entwurf' | 'geplant' | 'veroeffentlicht';

export const WEBHOOK_PLATFORM_LABELS: Record<WebhookSocialPlatform, string> = {
  tiktok: 'TikTok',
  instagram: 'Instagram Reels',
  facebook: 'Facebook',
  youtube_shorts: 'YouTube Shorts',
  linkedin: 'LinkedIn',
  x: 'X',
};

const VALID_STATUS = new Set<WebhookSocialStatus>(['entwurf', 'geplant', 'veroeffentlicht']);

export interface WebhookTopicInput {
  id: string;
  episode_number: number | null;
  title: string;
  publish_date: string | null;
}

export interface WebhookClipInput {
  id: string;
  headline: string | null;
  start_ms: number | null;
  end_ms: number | null;
  quote: string | null;
  video_url: string | null;
}

export interface WebhookPostInput {
  id: string;
  clip_id: string | null;
  platform: WebhookSocialPlatform;
  status: WebhookSocialStatus;
  scheduled_date: string | null;
  hook: string | null;
  body: string;
  hashtags: string | null;
}

export interface SocialWebhookPayload {
  schema: typeof SOCIAL_WEBHOOK_SCHEMA;
  sent_at: string;
  sent_by: string | null;
  site_url: string;
  topic: WebhookTopicInput;
  posts: Array<{
    id: string;
    platform: WebhookSocialPlatform;
    platform_label: string;
    status: WebhookSocialStatus;
    scheduled_date: string | null;
    hook: string | null;
    body: string;
    hashtags: string | null;
    copy_text: string;
    clip: WebhookClipInput | null;
  }>;
}

export interface SocialWebhookPostUpdate {
  post_id: string;
  status?: WebhookSocialStatus;
  published_url?: string;
}

export function formatWebhookCopyText(post: Pick<WebhookPostInput, 'hook' | 'body' | 'hashtags'>): string {
  return [post.hook?.trim(), post.body.trim(), post.hashtags?.trim()].filter(Boolean).join('\n\n');
}

export function buildSocialWebhookPayload(args: {
  topic: WebhookTopicInput;
  posts: WebhookPostInput[];
  clips: WebhookClipInput[];
  sentBy?: string | null;
  siteUrl?: string;
  sentAt?: string;
}): SocialWebhookPayload {
  const clipById = new Map(args.clips.map((c) => [c.id, c]));
  const siteUrl = (args.siteUrl?.trim() || 'https://www.zukunft-ist-relativ.de').replace(/\/+$/, '');
  return {
    schema: SOCIAL_WEBHOOK_SCHEMA,
    sent_at: args.sentAt ?? new Date().toISOString(),
    sent_by: args.sentBy ?? null,
    site_url: siteUrl,
    topic: {
      id: args.topic.id,
      episode_number: args.topic.episode_number ?? null,
      title: args.topic.title,
      publish_date: args.topic.publish_date ?? null,
    },
    posts: args.posts.map((p) => {
      const clip = p.clip_id ? clipById.get(p.clip_id) ?? null : null;
      return {
        id: p.id,
        platform: p.platform,
        platform_label: WEBHOOK_PLATFORM_LABELS[p.platform] ?? p.platform,
        status: p.status,
        scheduled_date: p.scheduled_date ?? null,
        hook: p.hook ?? null,
        body: p.body,
        hashtags: p.hashtags ?? null,
        copy_text: formatWebhookCopyText(p),
        clip: clip
          ? {
              id: clip.id,
              headline: clip.headline ?? null,
              start_ms: clip.start_ms ?? null,
              end_ms: clip.end_ms ?? null,
              quote: clip.quote ?? null,
              video_url: clip.video_url?.trim() ? clip.video_url.trim() : null,
            }
          : null,
      };
    }),
  };
}

/**
 * Wertet die optionale JSON-Antwort des Webhooks (n8n / Postiz-Bruecke) aus.
 * Erlaubt Rueckmeldungen wie:
 *   { "results": [{ "post_id": "<uuid>", "status": "geplant", "published_url": "https://..." }] }
 * Einfache Bestaetigungen ohne results (z. B. { "ok": true }) sind ebenfalls gueltig.
 */
export function parseSocialWebhookResponse(raw: unknown, allowedPostIds: Set<string>): SocialWebhookPostUpdate[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
  const list = (raw as Record<string, unknown>).results;
  if (!Array.isArray(list)) return [];

  const updates: SocialWebhookPostUpdate[] = [];
  const seen = new Set<string>();
  for (const item of list) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const o = item as Record<string, unknown>;
    const id = typeof o.post_id === 'string' ? o.post_id.trim() : typeof o.id === 'string' ? o.id.trim() : '';
    if (!id || !allowedPostIds.has(id) || seen.has(id)) continue;

    const status = typeof o.status === 'string' && VALID_STATUS.has(o.status as WebhookSocialStatus)
      ? (o.status as WebhookSocialStatus)
      : undefined;
    const urlRaw = typeof o.published_url === 'string' ? o.published_url.trim() : '';
    const publishedUrl = /^https?:\/\//i.test(urlRaw) ? urlRaw : undefined;
    if (!status && !publishedUrl) continue;

    seen.add(id);
    updates.push({ post_id: id, status, published_url: publishedUrl });
  }
  return updates;
}
