import { api } from '../lib/api';
import { buildSocialWebhookPayload, type SocialWebhookPayload } from '../../shared/studioSocialWebhook';
import { repo } from './repo';
import { loadSettings, loadTemplates, renderTemplate, type AiSettings, type RunMode, type StudioRun } from './ai';
import type { StudioClip } from './post';
import { fmtTime } from './transcript';
import type { StudioTopic } from './types';

/** Unterstützte Social-Media-Kanäle; welche aktiv sind, steht in studio_ai_settings.active_platforms. */
export type SocialPlatform = 'tiktok' | 'instagram' | 'facebook' | 'youtube_shorts' | 'linkedin' | 'x';

/** Veröffentlichungsstatus eines einzelnen Social-Media-Beitrags. */
export type SocialStatus = 'entwurf' | 'geplant' | 'veroeffentlicht';

export const PLATFORM_LABELS: Record<SocialPlatform, string> = {
  tiktok: 'TikTok',
  instagram: 'Instagram Reels',
  facebook: 'Facebook',
  youtube_shorts: 'YouTube Shorts',
  linkedin: 'LinkedIn',
  x: 'X',
};

export const ALL_PLATFORMS = Object.keys(PLATFORM_LABELS) as SocialPlatform[];
export const DEFAULT_PLATFORMS: SocialPlatform[] = ['tiktok', 'instagram', 'facebook'];

export const SOCIAL_STATUS_LABELS: Record<SocialStatus, string> = {
  entwurf: 'Entwurf',
  geplant: 'Geplant',
  veroeffentlicht: 'Veröffentlicht',
};

export interface StudioSocialPost {
  id: string;
  topic_id: string;
  clip_id: string | null;
  platform: SocialPlatform;
  scheduled_date: string | null;
  hook: string | null;
  body: string;
  hashtags: string | null;
  status: SocialStatus;
  /** Abrufe des Beitrags, von Hand eingetragen */
  views: number | null;
  published_url: string | null;
  /** Übergabe an ein Veröffentlichungs-Werkzeug (z. B. 'postiz'); null = nie übergeben */
  handoff_target?: string | null;
  handoff_ref?: string | null;
  handoff_at?: string | null;
  handoff_note?: string | null;
  run_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface ParsedSocialResult {
  videoPrompts: { clipId: string; prompt: string }[];
  posts: Omit<StudioSocialPost, 'id' | 'topic_id' | 'status' | 'run_id' | 'created_at' | 'updated_at' | 'views' | 'published_url'>[];
}

export interface Views7dEvaluation {
  median: number | null;
  rating: 'pushen' | 'halten' | 'pausieren' | null;
  dueReminder: boolean;
}

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const isIsoDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);

/**
 * Addiert Tage UTC-sicher auf ein ISO-Datum (YYYY-MM-DD), ohne Zeitzonen-Versatz.
 * Liefert null bei fehlendem oder ungültigem Ausgangsdatum.
 */
export function addDaysIso(isoDate: string | null | undefined, offsetDays: number): string | null {
  if (!isoDate || !isIsoDate(isoDate) || !Number.isFinite(offsetDays)) return null;
  const [y, m, d] = isoDate.split('-').map(Number);
  const check = new Date(Date.UTC(y, m - 1, d));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) return null;
  const target = new Date(Date.UTC(y, m - 1, d + Math.trunc(offsetDays)));
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${target.getUTCFullYear()}-${pad(target.getUTCMonth() + 1)}-${pad(target.getUTCDate())}`;
}

/** Normalisiert Plattform-Bezeichnungen aus KI-Antworten auf die Datenbankwerte. */
export function normalizePlatform(raw: unknown): SocialPlatform | null {
  const key = str(raw).toLowerCase().replace(/[\s-]+/g, '_');
  if (key === 'youtube_shorts' || key === 'youtube' || key === 'shorts' || key === 'yt_shorts') return 'youtube_shorts';
  if (key === 'instagram' || key === 'instagram_reels' || key === 'reels' || key === 'insta') return 'instagram';
  if (key === 'linkedin') return 'linkedin';
  if (key === 'tiktok' || key === 'tik_tok') return 'tiktok';
  if (key === 'facebook' || key === 'fb' || key === 'facebook_reels') return 'facebook';
  if (key === 'x' || key === 'twitter' || key === 'x_twitter' || key === 'twitter_x') return 'x';
  return null;
}

/**
 * Liest das JSON-Ergebnis eines Social-KI-Auftrags (tolerant gegenüber Code-Blöcken).
 * Ordnet clip_nr (1-basiert) den übergebenen freigegebenen Clips zu und staffelt Termine ab publishDate.
 */
export function parseSocialResult(
  text: string,
  approvedClips: Pick<StudioClip, 'id'>[],
  publishDate: string | null,
): ParsedSocialResult {
  const a = text.indexOf('{');
  const b = text.lastIndexOf('}');
  if (a < 0 || b <= a) throw new Error('Im Ergebnis wurde kein JSON gefunden.');
  let j: Record<string, unknown>;
  try {
    j = JSON.parse(text.slice(a, b + 1)) as Record<string, unknown>;
  } catch {
    throw new Error('Das Ergebnis ist kein gültiges JSON. Bitte die Antwort vollständig einfügen.');
  }

  const clipIdByNr = (nr: unknown): string | null => {
    const idx = Number(nr) - 1;
    return Number.isInteger(idx) && idx >= 0 && idx < approvedClips.length ? approvedClips[idx].id : null;
  };

  const seenClips = new Set<string>();
  const videoPrompts: { clipId: string; prompt: string }[] = [];
  for (const raw of Array.isArray(j.video_prompts) ? j.video_prompts : []) {
    const o = (raw ?? {}) as Record<string, unknown>;
    const clipId = clipIdByNr(o.clip_nr);
    const prompt = str(o.prompt);
    if (!clipId || !prompt || seenClips.has(clipId)) continue;
    seenClips.add(clipId);
    videoPrompts.push({ clipId, prompt });
  }

  const defaultOffsets = [0, 2, 5];
  const rawPosts = Array.isArray(j.posts) ? j.posts : [];
  const posts: ParsedSocialResult['posts'] = [];
  rawPosts.forEach((raw, idx) => {
    const o = (raw ?? {}) as Record<string, unknown>;
    const platform = normalizePlatform(o.plattform ?? o.platform);
    const hook = str(o.aufhaenger ?? o.hook) || null;
    const body = str(o.text ?? o.body);
    const hashtags = str(o.hashtags) || null;
    if (!platform || (!hook && !body)) return;
    const rawOffset = o.tag_offset;
    const offset = typeof rawOffset === 'number' && Number.isFinite(rawOffset)
      ? Math.max(0, Math.trunc(rawOffset))
      : defaultOffsets[idx % defaultOffsets.length];
    posts.push({
      clip_id: clipIdByNr(o.clip_nr),
      platform,
      scheduled_date: addDaysIso(publishDate, offset),
      hook,
      body,
      hashtags,
    });
  });

  return { videoPrompts, posts };
}

/** Formatiert einen Social-Post kopierfertig für die Zwischenablage. */
export function formatPostForCopy(post: Pick<StudioSocialPost, 'hook' | 'body' | 'hashtags'>): string {
  return [post.hook?.trim(), post.body.trim(), post.hashtags?.trim()].filter(Boolean).join('\n\n');
}

/** Prüft, ob ein noch nicht veröffentlichter Beitrag sein Geplant-Datum überschritten hat. */
export function isPostOverdue(
  post: Pick<StudioSocialPost, 'scheduled_date' | 'status'>,
  todayIso = new Date().toISOString().slice(0, 10),
): boolean {
  return post.status !== 'veroeffentlicht' && !!post.scheduled_date && post.scheduled_date < todayIso;
}

/** Sortiert Beiträge chronologisch nach Geplant-Datum; Beiträge ohne Datum stehen am Ende. */
export function sortCalendarPosts<T extends Pick<StudioSocialPost, 'scheduled_date' | 'platform'>>(posts: T[]): T[] {
  return [...posts].sort((x, y) => {
    if (x.scheduled_date && y.scheduled_date) {
      return x.scheduled_date.localeCompare(y.scheduled_date) || x.platform.localeCompare(y.platform);
    }
    if (x.scheduled_date) return -1;
    if (y.scheduled_date) return 1;
    return x.platform.localeCompare(y.platform);
  });
}

/**
 * Bewertet die Abrufe der ersten 7 Tage im Vergleich zum Median aller veröffentlichten Folgen
 * und meldet, ob die 7-Tage-Messung fällig ist (Veröffentlichung ≥ 7 Tage her, Zahl noch leer).
 */
export function evaluateViews7d(
  topic: Pick<StudioTopic, 'publish_date' | 'views_first_7_days'>,
  published: Pick<StudioTopic, 'views_first_7_days'>[],
  todayIso = new Date().toISOString().slice(0, 10),
): Views7dEvaluation {
  const nums = published
    .map(t => t.views_first_7_days)
    .filter((v): v is number => v !== null && Number.isFinite(v))
    .sort((a, b) => a - b);
  const median = nums.length === 0
    ? null
    : nums.length % 2 === 1
      ? nums[(nums.length - 1) / 2]
      : (nums[nums.length / 2 - 1] + nums[nums.length / 2]) / 2;

  const dueDate = addDaysIso(topic.publish_date, 7);
  const dueReminder = topic.views_first_7_days === null && !!dueDate && dueDate <= todayIso;

  const v = topic.views_first_7_days;
  const rating = v === null || median === null || median === 0
    ? null
    : v >= median * 1.3
      ? 'pushen'
      : v <= median * 0.7
        ? 'pausieren'
        : 'halten';

  return { median, rating, dueReminder };
}

/** Formatiert die freigegebenen Clips mit 1-basierter Nummer für den KI-Prompt. */
export function clipsForSocialPrompt(approvedClips: StudioClip[]): string {
  return approvedClips.map((c, idx) => {
    const time = c.start_ms !== null || c.end_ms !== null
      ? ` [${c.start_ms !== null ? fmtTime(c.start_ms) : '?'}–${c.end_ms !== null ? fmtTime(c.end_ms) : '?'}]`
      : '';
    return [
      `Clip ${idx + 1} (clip_nr: ${idx + 1})${time}: ${c.headline ?? '(ohne Überschrift)'}`,
      c.hook && `  Aufhänger (erste 3s): ${c.hook}`,
      c.quote && `  Wörtliches Zitat: „${c.quote}“`,
      c.outro && `  Schluss: ${c.outro}`,
    ].filter(Boolean).join('\n');
  }).join('\n\n');
}

// --- Datenzugriff & KI-Aufträge ----------------------------------------------

export const loadSocialPosts = (topicId: string) =>
  repo.list<StudioSocialPost>('studio_social_posts', { eq: { topic_id: topicId }, order: 'scheduled_date' });

export const loadAllSocialPosts = () =>
  repo.list<StudioSocialPost>('studio_social_posts', { order: 'scheduled_date' });

export const saveClipVideoPrompt = (clipId: string, videoPrompt: string | null) =>
  repo.update<StudioClip>('studio_clips', { id: clipId }, { video_prompt: videoPrompt?.trim() ? videoPrompt.trim() : null });

/** Speichert den Cloud-Link (Google Drive, OneDrive usw.) des fertigen Clip-Videos. */
export async function saveClipVideoUrl(clipId: string, videoUrl: string | null): Promise<StudioClip> {
  const url = videoUrl?.trim() || null;
  if (url && !/^https?:\/\//i.test(url)) {
    throw new Error('Der Video-Link muss mit http:// oder https:// beginnen.');
  }
  return repo.update<StudioClip>('studio_clips', { id: clipId }, { video_url: url });
}

/** Prüft auf dem Server, ob STUDIO_SOCIAL_WEBHOOK_URL gesetzt ist. */
export async function loadSocialWebhookConfig(): Promise<{ configured: boolean }> {
  try {
    return await api<{ configured: boolean }>('/admin/studio/social/config');
  } catch {
    return { configured: false };
  }
}

/** Sendet alle offenen/geplanten (oder gezielt ausgewählte) Beiträge an den n8n-/Postiz-Webhook. */
export async function publishSocialPosts(
  topicId: string,
  postIds?: string[],
): Promise<{ ok: boolean; sent: number; updated: number }> {
  return api<{ ok: boolean; sent: number; updated: number }>('/admin/studio/social/publish', {
    method: 'POST',
    body: postIds && postIds.length > 0 ? { topic_id: topicId, post_ids: postIds } : { topic_id: topicId },
  });
}

/** Ein eingerichtetes Übergabe-Ziel auf dem Server (Postiz oder Stella). */
export interface HandoffConfig {
  configured: boolean;
  target: string | null;
  url: string | null;
  reachable?: boolean;
  error?: string;
  /** nur Stella: das Projekt, in das übergeben wird */
  project?: { id: string; name: string };
  /** nur Stella: Arbeitsliste „Zu posten“ */
  open_url?: string;
  /** nur Stella: Einmal-Anmeldung eingerichtet (Menü öffnet dann /admin/stella) */
  sso?: boolean;
  platforms: { platform: SocialPlatform; connected: boolean; name: string | null }[];
}

export interface HandoffResult {
  post_id: string;
  platform: SocialPlatform;
  result: 'angelegt' | 'uebersprungen' | 'fehler';
  note: string | null;
}

export const HANDOFF_TARGET_LABELS: Record<string, string> = { postiz: 'Postiz', stella: 'Stella' };

/** Eingerichtete Übergabe-Ziele. Leer: Studio läuft ohne Übergabe weiter (Knöpfe ausgeblendet). */
export async function loadHandoffTargets(): Promise<HandoffConfig[]> {
  try {
    return (await api<{ targets: HandoffConfig[] }>('/admin/studio/handoff/config')).targets ?? [];
  } catch {
    return [];
  }
}

/** Übergibt Beiträge an ein Ziel (Postiz: Entwurf; Stella: zum Posten von Hand). Schon übergebene nur mit resend. */
export async function sendHandoff(
  topicId: string,
  target: string,
  postIds?: string[],
  resend = false,
): Promise<{ created: number; stopped: string | null; results: HandoffResult[]; open_url?: string }> {
  const body: Record<string, unknown> = { topic_id: topicId, target };
  if (postIds && postIds.length > 0) body.post_ids = postIds;
  if (resend) body.resend = true;
  return api('/admin/studio/handoff/send', { method: 'POST', body });
}

export interface HandoffSyncResult {
  checked: number;
  updated: number;
  problems: string[];
}

/** Rückmeldung „gepostet“ aus Postiz/Stella holen. Ohne übergebene, offene Beiträge fragt der Server niemanden. */
export async function syncHandoffStatus(topicId: string): Promise<HandoffSyncResult> {
  return api('/admin/studio/handoff/sync', { method: 'POST', body: { topic_id: topicId } });
}

/** Baut das offene Webhook-JSON (zir.social.publish.v1), z. B. zum Kopieren oder Testen in n8n / Postiz. */
export function buildSocialExportPayload(
  topic: StudioTopic,
  posts: StudioSocialPost[],
  clips: StudioClip[],
): SocialWebhookPayload {
  return buildSocialWebhookPayload({
    topic: {
      id: topic.id,
      episode_number: topic.episode_number,
      title: topic.title,
      publish_date: topic.publish_date,
    },
    posts: posts.map(p => ({
      id: p.id,
      clip_id: p.clip_id,
      platform: p.platform,
      status: p.status,
      scheduled_date: p.scheduled_date,
      hook: p.hook,
      body: p.body,
      hashtags: p.hashtags,
    })),
    clips: clips.map(c => ({
      id: c.id,
      headline: c.headline,
      start_ms: c.start_ms,
      end_ms: c.end_ms,
      quote: c.quote,
      video_url: c.video_url ?? null,
    })),
  });
}

export async function createSocialPost(
  topicId: string,
  draft: Pick<StudioSocialPost, 'platform' | 'scheduled_date' | 'hook' | 'body' | 'hashtags' | 'clip_id'> & { status?: SocialStatus },
): Promise<StudioSocialPost> {
  const now = new Date().toISOString();
  return repo.insert<StudioSocialPost>('studio_social_posts', {
    topic_id: topicId,
    clip_id: draft.clip_id,
    platform: draft.platform,
    scheduled_date: draft.scheduled_date || null,
    hook: draft.hook?.trim() || null,
    body: draft.body.trim(),
    hashtags: draft.hashtags?.trim() || null,
    status: draft.status ?? 'entwurf',
    run_id: null,
    updated_at: now,
  });
}

export async function updateSocialPost(
  id: string,
  patch: Partial<Pick<StudioSocialPost, 'platform' | 'scheduled_date' | 'hook' | 'body' | 'hashtags' | 'status' | 'clip_id' | 'views' | 'published_url'>>,
): Promise<StudioSocialPost> {
  const clean: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if ('platform' in patch && patch.platform) clean.platform = patch.platform;
  if ('scheduled_date' in patch) clean.scheduled_date = patch.scheduled_date || null;
  if ('hook' in patch) clean.hook = patch.hook?.trim() || null;
  if ('body' in patch && typeof patch.body === 'string') clean.body = patch.body.trim();
  if ('hashtags' in patch) clean.hashtags = patch.hashtags?.trim() || null;
  if ('status' in patch && patch.status) clean.status = patch.status;
  if ('clip_id' in patch) clean.clip_id = patch.clip_id ?? null;
  if ('views' in patch) {
    if (patch.views !== null && patch.views !== undefined && (!Number.isInteger(patch.views) || patch.views < 0)) {
      throw new Error('Abrufe bitte als ganze Zahl ab 0 eintragen.');
    }
    clean.views = patch.views ?? null;
  }
  if ('published_url' in patch) {
    const url = patch.published_url?.trim() || null;
    if (url && !/^https?:\/\//i.test(url)) throw new Error('Der Link muss mit http:// oder https:// beginnen.');
    clean.published_url = url;
  }
  return repo.update<StudioSocialPost>('studio_social_posts', { id }, clean);
}

export const deleteSocialPost = (id: string) => repo.remove('studio_social_posts', { id });

/** Legt einen KI-Auftrag für Video-Prompts und Social-Media-Beiträge an. */
export async function createSocialRun(
  topic: StudioTopic,
  approvedClips: StudioClip[],
  description: string | null,
  mode: RunMode,
): Promise<StudioRun> {
  if (approvedClips.length === 0) {
    throw new Error('Erst im Schritt „Veröffentlichen“ mindestens einen Clip auf „Nehmen“ setzen.');
  }
  const templates = await loadTemplates();
  const tpl = templates.find(t => t.key === 'social');
  if (!tpl) throw new Error('Vorlage „social“ fehlt. Bitte die Migration für Stufe 5 ausführen.');
  const voice = templates.find(t => t.key === 'stimmprofil')?.user_prompt ?? '';
  const vars = {
    titel: topic.title.trim(),
    nummer: topic.episode_number !== null ? `#${topic.episode_number} ` : '',
    veroeffentlichung: topic.publish_date ? topic.publish_date.split('-').reverse().join('.') : 'noch ohne festes Datum',
    beschreibung: description?.trim() || topic.summary?.trim() || '–',
    clips: clipsForSocialPrompt(approvedClips),
    kanaele: activePlatformsText(await loadSettings()),
    stimmprofil: voice.trim() || '–',
  };
  return repo.insert<StudioRun>('studio_runs', {
    kind: 'social',
    topic_id: topic.id,
    mode,
    system_prompt: renderTemplate(tpl.system_prompt, vars),
    prompt: renderTemplate(tpl.user_prompt, vars),
  });
}

/**
 * Übernimmt das Ergebnis eines Social-KI-Auftrags:
 * - Video-Prompts werden nur in freigegebene Clips geschrieben, deren video_prompt noch leer ist.
 * - Bei den Posts werden ausschließlich offene Entwürfe ersetzt; geplante oder veröffentlichte bleiben unberührt.
 */
export async function applySocialRun(
  topic: StudioTopic,
  run: StudioRun,
  approvedClips: StudioClip[],
  existingPosts: StudioSocialPost[],
): Promise<{ promptsSet: number; promptsPreserved: number; postsCreated: number; postsPreserved: number }> {
  if (run.status !== 'fertig' || !run.result) throw new Error('Auftrag ist noch nicht fertig');
  const parsed = parseSocialResult(run.result, approvedClips, topic.publish_date);

  let promptsSet = 0;
  let promptsPreserved = 0;
  for (const vp of parsed.videoPrompts) {
    const clip = approvedClips.find(c => c.id === vp.clipId);
    if (!clip) continue;
    if (clip.video_prompt?.trim()) {
      promptsPreserved++;
      continue;
    }
    await saveClipVideoPrompt(clip.id, vp.prompt);
    promptsSet++;
  }

  const drafts = existingPosts.filter(p => p.status === 'entwurf');
  const postsPreserved = existingPosts.length - drafts.length;
  for (const d of drafts) {
    await repo.remove('studio_social_posts', { id: d.id });
  }

  const now = new Date().toISOString();
  if (parsed.posts.length > 0) {
    await repo.insertMany('studio_social_posts', parsed.posts.map(p => ({
      ...p,
      topic_id: topic.id,
      status: 'entwurf',
      run_id: run.id,
      updated_at: now,
    })));
  }

  return { promptsSet, promptsPreserved, postsCreated: parsed.posts.length, postsPreserved };
}

/** Aktive Kanäle aus den Einstellungen; fehlt die Einstellung, gelten die Kanäle aus dem Plan. */
export function activePlatforms(settings: Pick<AiSettings, 'active_platforms'> | null): SocialPlatform[] {
  const list = (settings?.active_platforms ?? []).filter((p): p is SocialPlatform => p in PLATFORM_LABELS);
  return list.length ? list : DEFAULT_PLATFORMS;
}

/** Für den Platzhalter {{kanaele}}: Kennungen, die die KI im JSON verwenden soll. */
export function activePlatformsText(settings: Pick<AiSettings, 'active_platforms'> | null): string {
  return activePlatforms(settings).map(p => `${p} (${PLATFORM_LABELS[p]})`).join(', ');
}
