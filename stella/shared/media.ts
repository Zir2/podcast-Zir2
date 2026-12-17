// Mediathek und Posting-Log: Typen und reine Regeln - von Server und
// Oberflaeche gemeinsam genutzt (laeuft im Server ohne Build).
import { PLATFORM_SHORT, type Channel, type Platform, type Post } from './planning.ts';

export const ASSET_SOURCES = ['manual_upload', 'auto_generated', 'external_render'] as const;
export type AssetSource = (typeof ASSET_SOURCES)[number];

export const ASSET_SOURCE_LABELS: Record<AssetSource, string> = {
  manual_upload: 'Von Hand',
  auto_generated: 'KI-erzeugt',
  external_render: 'Externer Render',
};

export const CREATIVE_PATTERN = /^[a-z0-9][a-z0-9-]{0,79}$/;
export const LOCALE_PATTERN = /^[a-z]{2,3}(-[A-Z]{2})?$/;
export const MAX_TAGS = 30;
export const MAX_TAG_LENGTH = 50;

export interface Asset {
  id: string;
  project_id: string;
  campaign_id: string | null;
  title: string;
  tags: string[];
  url: string;
  thumb_url: string | null;
  source: AssetSource;
  creative: string | null;
  length_s: number | null;
  locale: string | null;
  format: string;
  created_at: string;
  updated_at: string;
  // aus captions (1:1), fehlt = leer
  caption_text?: string;
  caption_hashtags?: string;
  // Anzahl Beitraege, an denen das Medium haengt
  post_count?: number;
}

export interface PostAsset {
  post_id: string;
  asset_id: string;
  caption: string;
  position: number;
  created_at: string;
  asset: Asset;
}

export interface Publication {
  id: string;
  post_id: string;
  channel_id: string;
  published_at: string;
  url: string;
  note: string;
  created_at: string;
  // beim Kalender-Abruf mitgeliefert
  post_title?: string;
  platform?: Platform;
}

// Tags beschreiben die Idee, nicht die Datei: klein, ohne #, ohne Doppelte.
export function normalizeTags(raw: unknown): string[] | null {
  const list = typeof raw === 'string' ? raw.split(',') : Array.isArray(raw) ? raw : null;
  if (!list) return null;
  const out: string[] = [];
  for (const item of list) {
    if (typeof item !== 'string') return null;
    const tag = item.trim().replace(/^#+/, '').toLowerCase().slice(0, MAX_TAG_LENGTH);
    if (tag && !out.includes(tag)) out.push(tag);
  }
  return out.slice(0, MAX_TAGS);
}

export interface VariantAxes {
  campaign_id: string | null;
  creative: string | null;
  length_s: number | null;
  locale: string | null;
}

// Ist es eine Variante (Konzept gesetzt), braucht sie jede Achse (Spec 4.2).
// Liefert den Satz, was fehlt - oder null, wenn alles passt.
export function variantProblem(a: VariantAxes): string | null {
  if (!a.creative) return null;
  const missing: string[] = [];
  if (!a.campaign_id) missing.push('Kampagne');
  if (a.length_s == null) missing.push('Länge');
  if (!a.locale) missing.push('Sprache');
  if (!missing.length) return null;
  return `Eine Variante braucht Kampagne, Länge und Sprache – es fehlt: ${missing.join(', ')}. Ohne Konzept wird es ein einzelnes Medium.`;
}

// Gleiches Konzept = gleiche Kampagne und gleicher Konzeptname.
export function conceptKey(a: Pick<Asset, 'campaign_id' | 'creative'>): string | null {
  return a.creative ? `${a.campaign_id ?? ''}/${a.creative}` : null;
}

export interface VariantMatrix {
  campaign_id: string | null;
  creative: string;
  lengths: number[];
  locales: string[];
  // `${locale}|${length}` -> Medium
  cells: Record<string, Asset>;
}

export function cellKey(locale: string, length: number): string {
  return `${locale}|${length}`;
}

// Varianten-Matrix je Konzept: Zeilen Sprachen, Spalten Laengen.
export function variantMatrices(assets: Asset[]): VariantMatrix[] {
  const map = new Map<string, VariantMatrix>();
  for (const a of assets) {
    const key = conceptKey(a);
    if (!key || a.length_s == null || !a.locale) continue;
    let m = map.get(key);
    if (!m) {
      m = { campaign_id: a.campaign_id, creative: a.creative!, lengths: [], locales: [], cells: {} };
      map.set(key, m);
    }
    if (!m.lengths.includes(a.length_s)) m.lengths.push(a.length_s);
    if (!m.locales.includes(a.locale)) m.locales.push(a.locale);
    m.cells[cellKey(a.locale, a.length_s)] = a;
  }
  return [...map.values()]
    .map((m) => ({ ...m, lengths: m.lengths.sort((x, y) => x - y), locales: m.locales.sort() }))
    .sort((x, y) => x.creative.localeCompare(y.creative));
}

export function fmtLength(seconds: number | null): string {
  if (seconds == null) return '–';
  if (seconds < 60) return `${seconds} s`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return s ? `${m}:${String(s).padStart(2, '0')} min` : `${m} min`;
}

// Text zum Kopieren beim Posten von Hand: Aufhaenger, Text, Hashtags.
/** Offener Beitrag für „Zu posten“: noch nicht veröffentlicht, nichts im Posting-Log. */
export interface TodoPost extends Post {
  assets: { id: string; title: string; url: string; creative: string | null }[];
}

export function postText(post: Pick<Post, 'title' | 'body' | 'hashtags'>): string {
  return [post.title.trim(), post.body.trim(), post.hashtags.trim()].filter(Boolean).join('\n\n');
}

export function captionText(caption: string, hashtags: string): string {
  return [caption.trim(), hashtags.trim()].filter(Boolean).join('\n\n');
}

export interface CalendarMark {
  publication_id: string;
  post_id: string;
  channel_id: string;
  day: string;
  short: string;
  color: string | undefined;
  label: string;
}

function localDayKey(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Kalender-Markierungen kommen NUR aus dem Posting-Log (Spec 4.1): ein Beitrag
// auf "Veroeffentlicht" ohne Eintrag bekommt keine - genau das soll sichtbar sein.
export function calendarMarks(
  publications: Publication[],
  channels: Channel[],
  colors: Record<string, string>
): Map<string, CalendarMark[]> {
  const byDay = new Map<string, CalendarMark[]>();
  for (const pub of publications) {
    const ch = channels.find((c) => c.id === pub.channel_id);
    const platform = ch?.platform ?? pub.platform;
    const mark: CalendarMark = {
      publication_id: pub.id,
      post_id: pub.post_id,
      channel_id: pub.channel_id,
      day: localDayKey(pub.published_at),
      short: platform ? PLATFORM_SHORT[platform] : '?',
      color: colors[pub.channel_id],
      label: `Gepostet${ch ? ` auf ${ch.name}` : ''}: ${pub.post_title || 'Beitrag'}`,
    };
    byDay.set(mark.day, [...(byDay.get(mark.day) ?? []), mark]);
  }
  return byDay;
}
