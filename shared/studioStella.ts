// Übergabe-Ziel Stella (eigener Dienst, siehe stella/): reine Hilfsfunktionen ohne
// Netzwerk. Der Server (server/api/studio.ts) ruft damit die Stella-API auf.
// Stella veröffentlicht nicht selbst: dort wird von Hand gepostet und protokolliert.
//
// Läuft ohne Build in Node (Type Stripping): nur Typ-Syntax, Imports mit .ts.

import { postizDateFor } from './studioPostiz.ts';
import { formatWebhookCopyText, type WebhookPostInput, type WebhookSocialPlatform } from './studioSocialWebhook.ts';

export const STELLA_TARGET = 'stella';

/** Studio-Plattform -> Stella-Plattform. */
export const STELLA_PLATFORMS: Record<WebhookSocialPlatform, string> = {
  tiktok: 'tiktok',
  instagram: 'instagram',
  facebook: 'facebook',
  youtube_shorts: 'youtube',
  linkedin: 'linkedin',
  x: 'x',
};

export interface StellaChannel {
  id: string;
  platform: string;
  name: string;
  created_at?: string;
}

/** Erster Stella-Kanal der Plattform (ältester zuerst); null = nur Plattform-Absicht. */
export function matchStellaChannel(platform: WebhookSocialPlatform, channels: StellaChannel[]): StellaChannel | null {
  const wanted = STELLA_PLATFORMS[platform];
  const hits = channels.filter((c) => c.platform === wanted);
  hits.sort((a, b) => (a.created_at ?? '').localeCompare(b.created_at ?? ''));
  return hits[0] ?? null;
}

export const topicRef = (topicId: string) => `zir-topic:${topicId}`;
export const postRef = (postId: string) => `zir-post:${postId}`;

/** Kampagne je Folge. external_ref lässt eine erneute Übergabe dieselbe Kampagne finden. */
export function buildStellaCampaign(topic: { id: string; title: string; episode_number: number | null; publish_date?: string | null }) {
  return {
    name: `${topic.episode_number ? `#${topic.episode_number} ` : ''}${topic.title}`.slice(0, 200),
    goal: 'Folge bewerben',
    status: 'active',
    starts_on: topic.publish_date && /^\d{4}-\d{2}-\d{2}$/.test(topic.publish_date) ? topic.publish_date : null,
    external_ref: topicRef(topic.id),
  };
}

/** Beitrag für Stella: Aufhänger, Text, Hashtags getrennt; Termin 10 Uhr deutscher Zeit. */
export function buildStellaPost(args: {
  post: Pick<WebhookPostInput, 'id' | 'platform' | 'hook' | 'body' | 'hashtags' | 'scheduled_date' | 'status'>;
  campaignId: string;
  channel: StellaChannel | null;
}) {
  const { post, campaignId, channel } = args;
  return {
    campaign_id: campaignId,
    ...(channel ? { channel_id: channel.id } : { target_channel: STELLA_PLATFORMS[post.platform] }),
    // Ohne Aufhänger die erste Textzeile, damit der Beitrag in Listen erkennbar bleibt.
    title: ((post.hook ?? '').trim() || post.body.trim().split('\n')[0]).slice(0, 300),
    body: post.body.trim(),
    hashtags: (post.hashtags ?? '').trim().slice(0, 2000),
    status: post.status === 'veroeffentlicht' ? 'published' : post.scheduled_date ? 'scheduled' : 'draft',
    scheduled_at: post.scheduled_date ? postizDateFor(post.scheduled_date) : null,
    external_ref: postRef(post.id),
  };
}

/** Arbeitsliste „Zu posten“ in Stella; mit Thema nur die Beiträge dieser Folge (über external_ref). */
export function stellaTodoUrl(baseUrl: string, projectId: string, topicId?: string | null): string {
  return `${baseUrl}/p/${projectId}/zu-posten${topicId ? `?ref=${encodeURIComponent(topicRef(topicId))}` : ''}`;
}

export interface StudioClip {
  id: string;
  video_url: string | null;
  start_ms: number | null;
  end_ms: number | null;
  headline: string | null;
  hook: string | null;
}

/** Länge des Clips in Sekunden aus den Clip-Zeiten; null, wenn sie fehlen. */
export function clipLengthSeconds(clip: Pick<StudioClip, 'start_ms' | 'end_ms'>): number | null {
  if (clip.start_ms == null || clip.end_ms == null || clip.end_ms <= clip.start_ms) return null;
  return Math.max(1, Math.round((clip.end_ms - clip.start_ms) / 1000));
}

/**
 * Medium für Stella (nur Link). Mit Länge wird es eine Variante (Konzept = Clip,
 * Sprache de) - eine erneute Übergabe ersetzt sie dann, statt sie zu verdoppeln.
 * Ohne Länge ein einzelnes Medium; der Server sucht es vorher über den Link.
 */
export function buildStellaAsset(clip: StudioClip, campaignId: string, caption: string) {
  const length = clipLengthSeconds(clip);
  return {
    url: (clip.video_url ?? '').trim(),
    campaign_id: campaignId,
    title: (clip.headline || clip.hook || 'Clip').trim().slice(0, 300),
    source: 'external_render',
    format: '9:16',
    ...(length ? { creative: `clip-${clip.id.slice(0, 8).toLowerCase()}`, length_s: length, locale: 'de' } : {}),
    caption,
  };
}

/** Caption für das Medium: Text des ersten Beitrags zu diesem Clip. */
export function captionForClip(clipId: string, posts: Pick<WebhookPostInput, 'clip_id' | 'hook' | 'body' | 'hashtags'>[]): string {
  const first = posts.find((p) => p.clip_id === clipId);
  return first ? formatWebhookCopyText(first) : '';
}

/** Fehlertext aus einer Stella-Antwort ({ error: "…" }). */
export function stellaError(json: unknown): string {
  if (json && typeof json === 'object' && !Array.isArray(json)) {
    const e = (json as Record<string, unknown>).error;
    if (typeof e === 'string') return e.slice(0, 200);
  }
  return typeof json === 'string' ? json.slice(0, 200) : '';
}
