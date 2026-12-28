import type { StudioTopic } from './types';
import type { DailyStat } from './stats';
import { PLATFORM_LABELS, type SocialPlatform } from './social';

/** Monatlicher Kurzbericht: was lief, was nicht, Empfehlungen. Reine Funktionen, getestet. */

export interface ReportPost { platform: SocialPlatform; status: string; scheduled_date: string | null; views: number | null }
export interface ReportRun { created_at: string; cost_usd: number | null }

export interface MonthlyReport {
  month: string; // YYYY-MM
  episodes: { number: number | null; title: string; views: number | null; rating: 'pushen' | 'halten' | 'pausieren' | null }[];
  podcastPlays: number | null;
  podcastPlaysPrev: number | null;
  suspiciousDays: { day: string; plays: number }[];
  platforms: { platform: SocialPlatform; posts: number; views: number; withViews: number }[];
  aiCostUsd: number;
  missingViews: string[];
  recommendations: string[];
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  if (!s.length) return null;
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

export function prevMonth(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
}

export function buildMonthlyReport(
  month: string,
  topics: StudioTopic[],
  posts: ReportPost[],
  stats: DailyStat[],
  runs: ReportRun[],
  today = new Date().toISOString().slice(0, 10),
): MonthlyReport {
  const published = topics.filter(t => t.status === 'veroeffentlicht');
  const med = median(published.map(t => t.views_first_7_days).filter((v): v is number => v !== null));
  const rate = (v: number | null) =>
    v === null || !med ? null : v >= med * 1.3 ? 'pushen' as const : v <= med * 0.7 ? 'pausieren' as const : 'halten' as const;

  const episodes = published
    .filter(t => t.publish_date?.startsWith(month))
    .sort((a, b) => (a.publish_date ?? '').localeCompare(b.publish_date ?? ''))
    .map(t => ({ number: t.episode_number, title: t.title, views: t.views_first_7_days, rating: rate(t.views_first_7_days) }));

  const inMonth = (m: string) => stats.filter(s => s.day.startsWith(m));
  const clean = (rows: DailyStat[]) => rows.filter(r => !r.suspicious).reduce((sum, r) => sum + r.plays, 0);
  const cur = inMonth(month);
  const prev = inMonth(prevMonth(month));

  const monthPosts = posts.filter(p => p.status === 'veroeffentlicht' && p.scheduled_date?.startsWith(month));
  const platforms = (Object.keys(PLATFORM_LABELS) as SocialPlatform[])
    .map(platform => {
      const list = monthPosts.filter(p => p.platform === platform);
      return {
        platform, posts: list.length,
        views: list.reduce((s, p) => s + (p.views ?? 0), 0),
        withViews: list.filter(p => p.views !== null).length,
      };
    })
    .filter(x => x.posts > 0);

  const missingViews = published
    .filter(t => t.views_first_7_days === null && t.publish_date && t.publish_date <= addDays(today, -7))
    .map(t => `${t.episode_number !== null ? `#${t.episode_number} ` : ''}${t.title}`);

  const recommendations: string[] = [];
  const strong = episodes.filter(e => e.rating === 'pushen');
  const weak = episodes.filter(e => e.rating === 'pausieren');
  if (episodes.length === 0) recommendations.push('Diesen Monat ist keine Folge erschienen. Pausen kosten Hörer: nächste Folge fest einplanen.');
  else if (episodes.length < 2) recommendations.push('Nur eine Folge in diesem Monat. Ziel sind zwei (alle zwei Wochen).');
  if (strong.length) recommendations.push(`Mehr davon: ${strong.map(e => e.title).join('; ')}. Ähnliche Themen im Themenfinder suchen.`);
  if (weak.length) recommendations.push(`Schwächer gelaufen: ${weak.map(e => e.title).join('; ')}. Solche Themen eher pausieren oder stärker zuspitzen.`);
  const best = [...platforms].filter(p => p.withViews > 0).sort((a, b) => b.views / b.withViews - a.views / a.withViews)[0];
  if (best && platforms.length > 1) recommendations.push(`Stärkster Kanal nach Abrufen pro Beitrag: ${PLATFORM_LABELS[best.platform]}.`);
  if (monthPosts.length > 0 && monthPosts.every(p => p.views === null)) recommendations.push('Bei den veröffentlichten Beiträgen fehlen die Abrufe. Eintragen, sonst lässt sich kein Kanal vergleichen.');
  if (cur.some(s => s.suspicious)) recommendations.push('Auffällige Ausschläge (möglicher Bot-Verkehr) sind aus der Summe herausgerechnet.');
  if (missingViews.length) recommendations.push(`7-Tage-Abrufe fehlen noch bei: ${missingViews.join('; ')}.`);

  return {
    month,
    episodes,
    podcastPlays: cur.length ? clean(cur) : null,
    podcastPlaysPrev: prev.length ? clean(prev) : null,
    suspiciousDays: cur.filter(s => s.suspicious).map(s => ({ day: s.day, plays: s.plays })),
    platforms,
    aiCostUsd: runs.filter(r => r.created_at.startsWith(month)).reduce((s, r) => s + (Number(r.cost_usd) || 0), 0),
    missingViews,
    recommendations,
  };
}

function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
export const monthLabel = (m: string) => `${MONTHS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;

/** Der Bericht als Text zum Kopieren (z. B. für Tobias oder eine Notiz). */
export function reportToText(r: MonthlyReport): string {
  const lines = [`Monatsbericht ${monthLabel(r.month)}`, ''];
  lines.push('Folgen:');
  if (r.episodes.length === 0) lines.push('- keine erschienen');
  for (const e of r.episodes) lines.push(`- ${e.number !== null ? `#${e.number} ` : ''}${e.title}: ${e.views ?? '–'} Abrufe in 7 Tagen${e.rating ? ` (${e.rating})` : ''}`);
  if (r.podcastPlays !== null) {
    const diff = r.podcastPlaysPrev ? Math.round(((r.podcastPlays - r.podcastPlaysPrev) / r.podcastPlaysPrev) * 100) : null;
    lines.push('', `Abrufe gesamt (ohne Ausschläge): ${r.podcastPlays}${diff !== null ? ` (${diff >= 0 ? '+' : ''}${diff} % zum Vormonat)` : ''}`);
  }
  if (r.platforms.length) {
    lines.push('', 'Social Media:');
    for (const p of r.platforms) lines.push(`- ${PLATFORM_LABELS[p.platform]}: ${p.posts} Beiträge, ${p.views} Abrufe${p.withViews < p.posts ? ` (bei ${p.posts - p.withViews} fehlt die Zahl)` : ''}`);
  }
  lines.push('', `KI-Kosten: ${r.aiCostUsd.toFixed(2)} USD`, '', 'Empfehlungen:');
  for (const x of r.recommendations.length ? r.recommendations : ['keine']) lines.push(`- ${x}`);
  return lines.join('\n');
}
