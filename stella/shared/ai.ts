// KI in Stella (Etappe 5): Prompts bauen, Antworten tolerant lesen, Grenzen pruefen.
// Reine Funktionen ohne Netzwerk und Datenbank - Server, Oberflaeche und Tests
// nutzen dieselben. Nur Typ-Syntax (Type Stripping).
import { PLATFORM_LABELS, PLATFORMS, PROFILE_SPECS, type Platform, type ProfileKind } from './planning.ts';
import type { ProjectType } from './types.ts';

export const PROMPT_KINDS = ['image', 'video'] as const;
export type PromptKind = (typeof PROMPT_KINDS)[number];
export const PROMPT_KIND_LABELS: Record<PromptKind, string> = { image: 'Bild', video: 'Video' };

export const JOB_KINDS = ['campaign_ideas', 'campaign_posts'] as const;
export type JobKind = (typeof JOB_KINDS)[number];
export const JOB_STATUSES = ['pending', 'running', 'done', 'failed'] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];
export const JOB_STATUS_LABELS: Record<JobStatus, string> = {
  pending: 'Wartet',
  running: 'Läuft',
  done: 'Fertig',
  failed: 'Fehlgeschlagen',
};

export interface GenerationJob {
  id: string;
  project_id: string;
  campaign_id: string | null;
  post_id: string | null;
  kind: JobKind;
  status: JobStatus;
  model: string;
  input: Record<string, unknown>;
  result: { ideas?: CampaignIdea[]; post_ids?: string[] } | null;
  error: string | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
}

export interface SavedPrompt {
  id: string;
  post_id: string;
  kind: PromptKind;
  text: string;
  asset_id: string | null;
  created_at: string;
}

export interface ModelProfile {
  id: string;
  name: string;
  model: string;
  note: string;
  created_at: string;
}

export interface AiStatus {
  openrouter: boolean;
  default_model: string;
  monthly_limit_usd: number;
  month_cost_usd: number;
  // Spec 1/8: Bild-KI und HeyGen sind vorgesehen, aber an keinen Anbieter angebunden.
  image_provider: null;
  video_provider: null;
}

export interface InsightSnapshot {
  id: string;
  project_id: string;
  channel_id: string | null;
  measured_on: string;
  followers: number | null;
  views: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  note: string;
  created_at: string;
  updated_at: string;
}

export const INSIGHT_METRICS = ['followers', 'views', 'likes', 'comments', 'shares'] as const;
export type InsightMetric = (typeof INSIGHT_METRICS)[number];
export const INSIGHT_METRIC_LABELS: Record<InsightMetric, string> = {
  followers: 'Follower',
  views: 'Aufrufe',
  likes: 'Likes',
  comments: 'Kommentare',
  shares: 'Geteilt',
};

// --- Kontext aus den Profilen ------------------------------------------------

export type ProfileRows = Partial<Record<ProfileKind, Record<string, unknown> | null>>;

const KINDS_BY_TYPE: Record<ProjectType, ProfileKind[]> = {
  avatar: ['persona', 'visual-dna'],
  brand: ['brand-profile', 'brand-visual'],
};

/** Profilfelder als Textblock mit Ueberschriften; leere Felder fallen weg. */
export function profileContext(type: ProjectType, rows: ProfileRows): string {
  const parts: string[] = [];
  for (const kind of KINDS_BY_TYPE[type]) {
    const spec = PROFILE_SPECS[kind];
    const row = rows[kind];
    const lines = spec.fields
      .map((f) => [f.label, typeof row?.[f.key] === 'string' ? (row[f.key] as string).trim() : ''] as const)
      .filter(([, v]) => v)
      .map(([label, v]) => `- ${label}: ${v}`);
    if (lines.length) parts.push(`${spec.title}:\n${lines.join('\n')}`);
  }
  return parts.join('\n\n');
}

export interface PromptPost {
  title: string;
  body: string;
  hashtags: string;
  target_channel: Platform | null;
}

/**
 * Manueller Prompt (Spec 8, MANUAL) fuer ein Bild- oder Video-Werkzeug. Der Mensch
 * kopiert ihn, erzeugt das Medium woanders und traegt den Link ein.
 */
export function buildMediaPrompt(kind: PromptKind, input: { projectName: string; type: ProjectType; profiles: ProfileRows; post: PromptPost }): string {
  const { post } = input;
  const platform = post.target_channel ? PLATFORM_LABELS[post.target_channel] : null;
  const format = kind === 'video'
    ? platform === 'YouTube' || !platform ? 'Hochformat 9:16, 20–45 Sekunden' : 'Hochformat 9:16, 15–30 Sekunden'
    : platform === 'Instagram' ? 'quadratisch 1:1 oder 4:5' : platform === 'Pinterest' ? 'Hochformat 2:3' : 'Hochformat 9:16';
  const ctx = profileContext(input.type, input.profiles);
  const topic = [post.title.trim(), post.body.trim()].filter(Boolean).join('\n');
  const lines = [
    kind === 'video'
      ? `Erstelle ein kurzes Social-Media-Video für „${input.projectName}“${platform ? ` (${platform})` : ''}.`
      : `Erstelle ein Bild für einen Social-Media-Beitrag von „${input.projectName}“${platform ? ` (${platform})` : ''}.`,
    '',
    `Format: ${format}.`,
    '',
    'Worum es geht:',
    topic || '(noch kein Text – bitte ein passendes Motiv zum Projekt wählen)',
  ];
  if (ctx) lines.push('', input.type === 'avatar' ? 'So sieht und spricht die Person aus (einhalten):' : 'Marke und Bildsprache (einhalten):', ctx);
  lines.push(
    '',
    kind === 'video'
      ? 'Gib mir Szenen mit Bildbeschreibung, gesprochenem Text und Einblendungen. Der erste Satz muss in zwei Sekunden neugierig machen.'
      : 'Kein Text im Bild, außer er ist ausdrücklich verlangt. Keine Logos fremder Marken.'
  );
  return lines.join('\n');
}

// --- Prompts fuer OpenRouter (Spec 8, AUTO) -------------------------------------

export interface ChatPrompt {
  system: string;
  prompt: string;
}

const JSON_RULE = 'Antworte ausschließlich mit gültigem JSON ohne Erklärungen und ohne Markdown.';

export function buildCampaignIdeasPrompt(input: { projectName: string; type: ProjectType; profiles: ProfileRows; count: number; hint: string; existing: string[] }): ChatPrompt {
  const ctx = profileContext(input.type, input.profiles);
  return {
    system: `Du planst Social-Media-Kampagnen auf Deutsch. ${JSON_RULE}`,
    prompt: [
      `Schlage ${input.count} Kampagnen für „${input.projectName}“ vor.`,
      ctx ? `\n${ctx}` : '',
      input.hint.trim() ? `\nWunsch: ${input.hint.trim()}` : '',
      input.existing.length ? `\nDiese Kampagnen gibt es schon (nicht wiederholen): ${input.existing.slice(0, 30).join('; ')}` : '',
      '\nFormat: {"campaigns":[{"name":"kurzer Name","goal":"Ziel in einem Satz","description":"Idee in 2–3 Sätzen"}]}',
    ].join('\n'),
  };
}

export function buildCampaignPostsPrompt(input: {
  projectName: string;
  type: ProjectType;
  profiles: ProfileRows;
  campaign: { name: string; goal: string; description: string };
  platforms: Platform[];
  count: number;
}): ChatPrompt {
  const ctx = profileContext(input.type, input.profiles);
  const platforms = input.platforms.length ? input.platforms : (['instagram', 'tiktok'] as Platform[]);
  return {
    system: `Du schreibst Social-Media-Beiträge auf Deutsch, passend zur Plattform. ${JSON_RULE}`,
    prompt: [
      `Schreibe ${input.count} Beiträge für die Kampagne „${input.campaign.name}“ von „${input.projectName}“.`,
      input.campaign.goal.trim() ? `Ziel: ${input.campaign.goal.trim()}` : '',
      input.campaign.description.trim() ? `Idee: ${input.campaign.description.trim()}` : '',
      ctx ? `\n${ctx}` : '',
      `\nPlattformen (verteile die Beiträge darauf): ${platforms.join(', ')}`,
      '\nFormat: {"posts":[{"platform":"eine der Plattformen","title":"Aufhänger, erster Satz","body":"Text","hashtags":"#a #b"}]}',
    ].filter(Boolean).join('\n'),
  };
}

// --- Antworten lesen (JSON erzwungen, mit Rueckfall) ------------------------------

/**
 * Liest JSON auch dann, wenn ein Modell es in Markdown-Bloecke oder Text packt.
 * null, wenn nichts Brauchbares drinsteht.
 */
export function parseJsonLoose(text: string): unknown {
  const raw = text.trim();
  const attempts = [raw];
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) attempts.push(fenced[1].trim());
  const firstObj = raw.indexOf('{');
  const firstArr = raw.indexOf('[');
  const starts = [firstObj, firstArr].filter((i) => i >= 0).sort((a, b) => a - b);
  for (const start of starts) {
    const end = raw.lastIndexOf(raw[start] === '{' ? '}' : ']');
    if (end > start) attempts.push(raw.slice(start, end + 1));
  }
  for (const a of attempts) {
    try {
      return JSON.parse(a);
    } catch {
      // naechster Versuch
    }
  }
  return null;
}

function listFrom(json: unknown, key: string): unknown[] {
  if (Array.isArray(json)) return json;
  if (json && typeof json === 'object' && Array.isArray((json as Record<string, unknown>)[key])) {
    return (json as Record<string, unknown[]>)[key];
  }
  return [];
}

const str = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');

export interface CampaignIdea {
  name: string;
  goal: string;
  description: string;
}

export function normalizeCampaignIdeas(json: unknown, max = 10): CampaignIdea[] {
  return listFrom(json, 'campaigns')
    .map((x) => {
      const o = (x ?? {}) as Record<string, unknown>;
      return { name: str(o.name, 200), goal: str(o.goal, 2000), description: str(o.description, 8000) };
    })
    .filter((i) => i.name)
    .slice(0, max);
}

export interface PostSuggestion {
  platform: Platform | null;
  title: string;
  body: string;
  hashtags: string;
}

export function normalizePostSuggestions(json: unknown, allowed: Platform[], max = 20): PostSuggestion[] {
  return listFrom(json, 'posts')
    .map((x) => {
      const o = (x ?? {}) as Record<string, unknown>;
      const p = str(o.platform, 30).toLowerCase() as Platform;
      const platform = (PLATFORMS as readonly string[]).includes(p) && (!allowed.length || allowed.includes(p)) ? p : null;
      const hashtags = Array.isArray(o.hashtags) ? o.hashtags.filter((h) => typeof h === 'string').join(' ') : o.hashtags;
      return { platform, title: str(o.title, 300), body: str(o.body, 20000), hashtags: str(hashtags, 2000) };
    })
    .filter((s) => s.title || s.body)
    .slice(0, max);
}

// --- Modell und Kosten --------------------------------------------------------

/** Projektmodell vor Standardmodell (Admin) vor OPENROUTER_MODEL. Leer = keins gewaehlt. */
export function resolveModel(projectModel: string | null | undefined, defaultModel: string | null | undefined, envModel: string | undefined): string {
  return projectModel?.trim() || defaultModel?.trim() || envModel?.trim() || '';
}

/** Fehlertext, wenn die Monatsgrenze erreicht ist, sonst null. */
export function monthLimitProblem(monthCostUsd: number, limitUsd: number): string | null {
  if (limitUsd <= 0) return 'Die Monatsgrenze für KI steht auf 0 – KI-Vorschläge sind ausgeschaltet. Unter Admin erhöhen.';
  if (monthCostUsd >= limitUsd) {
    return `Monatsgrenze erreicht: ${monthCostUsd.toFixed(2)} von ${limitUsd.toFixed(2)} USD verbraucht. Unter Admin erhöhen oder bis zum Monatsende warten.`;
  }
  return null;
}

export function fmtUsd(v: number | string | null | undefined): string {
  const n = typeof v === 'string' ? Number(v) : v ?? 0;
  return `${(Number.isFinite(n) ? n : 0).toFixed(n !== 0 && Math.abs(n) < 0.01 ? 4 : 2)} USD`;
}
