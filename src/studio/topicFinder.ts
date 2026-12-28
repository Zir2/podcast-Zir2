import { repo } from './repo';
import { createTopic } from './studioService';
import { renderTemplate, shortTitle, type StudioRun, type RunMode, loadTemplates } from './ai';
import { collectArchiveLinks, frequentTermsWithoutEpisode, tokens, type ArchiveEpisode } from './archive';
import type { StudioTopic, TopicDraft } from './types';

export type Pattern = 'pushen' | 'halten' | 'pausieren';

export interface PatternRow {
  number: number;
  title: string;
  views: number | null;
  pattern: Pattern | null;
}

/**
 * Einteilung nach Abrufen der ersten 7 Tage (Content-Strategie aus dem Plan):
 * ab 130 % des Medians "pushen", bis 70 % "pausieren", dazwischen "halten".
 * Folgen ohne Zahl bekommen keine Einordnung.
 */
export function successPattern(published: Pick<StudioTopic, 'episode_number' | 'title' | 'views_first_7_days'>[]): PatternRow[] {
  const views = published.map(t => t.views_first_7_days).filter((v): v is number => v !== null).sort((a, b) => a - b);
  const median = views.length
    ? views.length % 2 ? views[(views.length - 1) / 2] : (views[views.length / 2 - 1] + views[views.length / 2]) / 2
    : 0;
  return published
    .filter(t => t.episode_number !== null)
    .map((t): PatternRow => ({
      number: t.episode_number as number,
      title: t.title,
      views: t.views_first_7_days,
      pattern: t.views_first_7_days === null || !median ? null
        : t.views_first_7_days >= median * 1.3 ? 'pushen'
        : t.views_first_7_days <= median * 0.7 ? 'pausieren' : 'halten',
    }))
    .sort((a, b) => b.number - a.number);
}

export interface TopicSuggestion {
  title: string;
  summary: string;
  why: string;
  pattern: string;
  similar: number[];
  sources: { title: string; url: string }[];
}

/** Liest das Ergebnis des Themenfinders; tolerant gegenüber Text und Code-Blöcken. */
export function parseTopicsResult(text: string): TopicSuggestion[] {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('Im Ergebnis wurde kein JSON gefunden.');
  let j: { themen?: unknown };
  try {
    j = JSON.parse(text.slice(start, end + 1));
  } catch {
    throw new Error('Das Ergebnis ist kein gültiges JSON. Bitte die Antwort vollständig einfügen.');
  }
  const out: TopicSuggestion[] = [];
  for (const raw of Array.isArray(j.themen) ? j.themen : []) {
    const o = (raw ?? {}) as Record<string, unknown>;
    const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
    const title = str(o.titel).slice(0, 200);
    if (!title) continue;
    out.push({
      title,
      summary: str(o.worum),
      why: str(o.warum),
      pattern: str(o.muster),
      similar: (Array.isArray(o.aehnliche_folgen) ? o.aehnliche_folgen : [])
        .map(n => Number(n)).filter(n => Number.isInteger(n) && n > 0),
      sources: (Array.isArray(o.quellen) ? o.quellen : [])
        .map(q => (q ?? {}) as Record<string, unknown>)
        .map(q => ({ title: str(q.titel) || str(q.url), url: str(q.url) }))
        .filter(q => /^https?:\/\//i.test(q.url)),
    });
  }
  return out;
}

const stem = (w: string) => (w.length >= 5 ? w.replace(/(en|er|es|e|n|s)$/, '') : w);
const norm = (s: string) => tokens(s).map(stem).sort().join(' ');

/** true, wenn es schon ein Thema mit (fast) gleichem Titel gibt (auch Singular/Plural wie Robotaxi/Robotaxis). */
export function isDuplicateTitle(title: string, existing: { title: string }[]): boolean {
  const n = norm(title);
  const words = new Set(tokens(title).map(stem));
  return existing.some(e => {
    if (norm(e.title) === n) return true;
    const other = new Set(tokens(e.title).map(stem));
    if (words.size === 0 || other.size === 0) return false;
    const shared = [...words].filter(w => other.has(w)).length;
    return shared / Math.min(words.size, other.size) >= 0.8;
  });
}

export function suggestionNotes(s: TopicSuggestion, today = new Date()): string {
  return [
    `KI-Vorschlag aus dem Themenfinder vom ${today.toLocaleDateString('de-DE')}. Bitte prüfen.`,
    s.why && `Warum: ${s.why}`,
    s.pattern && `Muster: ${s.pattern}`,
    s.similar.length ? `Ähnliche Folgen: ${s.similar.map(n => `#${n}`).join(', ')}` : '',
    s.sources.length ? `Quellen (ungeprüft):\n${s.sources.map(q => `- ${q.title}: ${q.url}`).join('\n')}` : '',
  ].filter(Boolean).join('\n');
}

/**
 * Fasst erschienene Folgen kompakt in drei Zeilen zusammen (Stark / Schwach / Übrige),
 * mit Kurztiteln statt voller Untertitel – spart rund zwei Drittel der Tokens.
 */
export function compactSuccessPattern(
  published: Pick<StudioTopic, 'episode_number' | 'title' | 'views_first_7_days'>[],
): string {
  const rows = successPattern(published);
  if (rows.length === 0) return '–';
  const strong = rows
    .filter(r => r.pattern === 'pushen')
    .sort((a, b) => (b.views ?? 0) - (a.views ?? 0))
    .map(r => `#${r.number} ${shortTitle(r.title)} (${r.views})`);
  const weak = rows
    .filter(r => r.pattern === 'pausieren')
    .sort((a, b) => (a.views ?? 0) - (b.views ?? 0))
    .map(r => `#${r.number} ${shortTitle(r.title)} (${r.views})`);
  const other = rows
    .filter(r => r.pattern !== 'pushen' && r.pattern !== 'pausieren')
    .map(r => `#${r.number} ${shortTitle(r.title)}`);

  const lines: string[] = [];
  if (strong.length) lines.push(`Stark (mehr davon): ${strong.join('; ')}`);
  if (weak.length) lines.push(`Schwach (meiden): ${weak.join('; ')}`);
  if (other.length) lines.push(`Weitere erschienene Folgen (nicht wiederholen): ${other.join('; ')}`);
  return lines.join('\n');
}

/** Kompakte Einzeiler-Liste echter Seitenthemen aus den Transkripten. */
export function compactFrequentTerms(archive: ArchiveEpisode[], maxTerms = 12): string {
  const list = frequentTermsWithoutEpisode(archive, maxTerms);
  if (list.length === 0) return '–';
  return list
    .map(t => {
      const eps = t.episodes.slice(0, 6).map(n => `#${n}`).join(',');
      const more = t.episodes.length > 6 ? ',…' : '';
      return `${t.label ?? t.term} (${eps}${more})`;
    })
    .join('; ');
}

/** Entdoppelt geplante Folgen & Ideen (Planung zuerst) und kürzt auf Kurztitel in einer Zeile. */
export function compactExistingTopics(
  topics: Pick<StudioTopic, 'episode_number' | 'title' | 'status'>[],
): string {
  const open = topics
    .filter(t => t.status !== 'veroeffentlicht' && t.status !== 'abgelehnt')
    .sort((a, b) => {
      if (a.episode_number !== null && b.episode_number !== null) return a.episode_number - b.episode_number;
      if (a.episode_number !== null) return -1;
      if (b.episode_number !== null) return 1;
      return 0;
    });
  const kept: Pick<StudioTopic, 'episode_number' | 'title'>[] = [];
  for (const t of open) {
    if (isDuplicateTitle(t.title, kept)) continue;
    kept.push(t);
  }
  if (kept.length === 0) return '–';
  return kept
    .map(t => `${t.episode_number !== null ? `#${t.episode_number} ` : ''}${shortTitle(t.title)}`)
    .join('; ');
}

/** Kürzt das Stimmprofil für die Themensuche (ohne Begrüßungsformel und Überschriften). */
export function compactVoiceForTopics(voice: string): string {
  const lines = voice
    .split(/\r?\n/)
    .map(l => l.trim().replace(/^[-*]\s*/, ''))
    .filter(Boolean)
    .filter(l => !/^(merkmale|entwurf)\b/i.test(l))
    .filter(l => !/^einstieg\s*:/i.test(l));
  if (lines.length === 0) return '–';
  const out: string[] = [];
  let inNever = false;
  let total = 0;
  for (const l of lines) {
    if (/^nie\s*:?$/i.test(l)) {
      inNever = true;
      continue;
    }
    const entry = inNever ? `Nie: ${l}` : l;
    if (out.length > 0 && total + entry.length > 340) break;
    out.push(entry);
    total += entry.length + 2;
  }
  return out.join('; ');
}

/** Formatiert gesammelte Links aus früheren Folgen & Notizen kompakt für den Themenfinder-Prompt. */
export function linksForTopicsPrompt(
  archive: ArchiveEpisode[],
  topics: Pick<StudioTopic, 'id' | 'episode_number' | 'title' | 'notes'>[] = [],
  maxLinks = 15,
): string {
  const all = collectArchiveLinks(archive, topics).slice(0, maxLinks);
  if (all.length === 0) return '–';
  return all
    .map(l => {
      const prefix = l.episodeNumber !== null ? `#${l.episodeNumber} ${shortTitle(l.contextTitle)}` : shortTitle(l.contextTitle);
      const shortDesc = l.description
        ? ` — ${l.description.length > 70 ? `${l.description.slice(0, 69).trimEnd()}…` : l.description}`
        : '';
      return `- ${prefix} → ${l.title} (${l.url})${shortDesc}`;
    })
    .join('\n');
}

export async function createTopicsRun(
  topics: StudioTopic[],
  archive: ArchiveEpisode[],
  mode: RunMode,
  count = 5,
): Promise<StudioRun> {
  const templates = await loadTemplates();
  const tpl = templates.find(t => t.key === 'themen');
  if (!tpl) throw new Error('Vorlage „themen“ fehlt. Bitte die Migration für Stufe 3 ausführen.');
  const voice = templates.find(t => t.key === 'stimmprofil')?.user_prompt ?? '';
  const published = topics.filter(t => t.status === 'veroeffentlicht');
  const gesammelteLinks = linksForTopicsPrompt(archive, topics);
  const vars = {
    anzahl: String(count),
    erfolgsmuster: compactSuccessPattern(published),
    haeufige_begriffe: compactFrequentTerms(archive),
    gesammelte_links: gesammelteLinks,
    vorhandene_themen: compactExistingTopics(topics),
    stimmprofil: compactVoiceForTopics(voice),
  };
  let renderedPrompt = renderTemplate(tpl.user_prompt, vars);
  if (gesammelteLinks === '–') {
    // Leeren Link-Block komplett entfernen, um Tokens zu sparen
    renderedPrompt = renderedPrompt.replace(/\n*[^\n]*Links[^\n]*:\n–\n*/gi, '\n\n');
  } else if (!tpl.user_prompt.includes('gesammelte_links')) {
    const block = `\nGesammelte Links aus früheren Folgen (für Fortsetzungen):\n${gesammelteLinks}\n`;
    renderedPrompt = renderedPrompt.includes('</daten>')
      ? renderedPrompt.replace('</daten>', `${block}</daten>`)
      : `${renderedPrompt}\n${block}`;
  }
  return repo.insert<StudioRun>('studio_runs', {
    kind: 'themen',
    topic_id: null,
    mode,
    system_prompt: renderTemplate(tpl.system_prompt, vars),
    prompt: renderedPrompt.replace(/\n{3,}/g, '\n\n').trim(),
  });
}

/** Legt nur neue Vorschläge an (Status Vorschlag, Quelle KI); überschreibt nie etwas. */
export async function applyTopicsRun(run: StudioRun, existing: StudioTopic[]) {
  if (run.status !== 'fertig' || !run.result) throw new Error('Auftrag ist noch nicht fertig');
  const suggestions = parseTopicsResult(run.result);
  const created: StudioTopic[] = [];
  const skipped: string[] = [];
  const known = [...existing];
  for (const s of suggestions) {
    if (isDuplicateTitle(s.title, known)) { skipped.push(s.title); continue; }
    const draft: TopicDraft = {
      episode_number: null, title: s.title, status: 'vorschlag', recording_date: null, publish_date: null,
      summary: s.summary || null, notes: suggestionNotes(s), duration_minutes: null, transcript_state: null,
      views_first_7_days: null,
    };
    const t = await createTopic(draft, 'ki');
    created.push(t);
    known.push(t);
  }
  return { created, skipped };
}

export const loadTopicRuns = () =>
  repo.list<StudioRun>('studio_runs', { eq: { kind: 'themen' }, order: 'created_at', ascending: false, limit: 10 });
