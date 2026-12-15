import { repo } from './repo';
import { createTopic } from './studioService';
import { renderTemplate, type StudioRun, type RunMode, loadTemplates } from './ai';
import { frequentTermsWithoutEpisode, tokens, type ArchiveEpisode } from './archive';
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

const norm = (s: string) => tokens(s).sort().join(' ');

/** true, wenn es schon ein Thema mit (fast) gleichem Titel gibt. */
export function isDuplicateTitle(title: string, existing: { title: string }[]): boolean {
  const n = norm(title);
  const words = new Set(tokens(title));
  return existing.some(e => {
    if (norm(e.title) === n) return true;
    const other = new Set(tokens(e.title));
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
  const vars = {
    anzahl: String(count),
    erfolgsmuster: successPattern(published)
      .map(r => `- #${r.number} ${r.title}: ${r.views ?? '–'} Abrufe${r.pattern ? ` (${r.pattern})` : ''}`).join('\n') || '–',
    haeufige_begriffe: frequentTermsWithoutEpisode(archive)
      .map(t => `- ${t.term}: ${t.episodes.length} Folgen (${t.episodes.map(n => `#${n}`).join(', ')})`).join('\n') || '–',
    vorhandene_themen: topics.filter(t => t.status !== 'veroeffentlicht' && t.status !== 'abgelehnt')
      .map(t => `- ${t.episode_number !== null ? `#${t.episode_number} ` : ''}${t.title}`).join('\n') || '–',
    stimmprofil: voice.trim() || '–',
  };
  return repo.insert<StudioRun>('studio_runs', {
    kind: 'themen',
    topic_id: null,
    mode,
    system_prompt: renderTemplate(tpl.system_prompt, vars),
    prompt: renderTemplate(tpl.user_prompt, vars),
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
