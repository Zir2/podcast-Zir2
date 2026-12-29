import { repo } from './repo';
import { buildNotebookPrompt } from './prompt';
import type { StudioTopic } from './types';
import { notify } from './notify';
import { tokens } from './archive';
import { normalizeUrl } from '../lib/linkParser';

// --- Typen ------------------------------------------------------------------

export type RunKind = 'paket' | 'themen' | 'shownotes' | 'clips' | 'social' | 'stimmprofil' | 'nachbereitung';
export type RunMode = 'server' | 'lokal';
export type RunStatus = 'offen' | 'laeuft' | 'fertig' | 'fehler';
export type FactStatus = 'ungeprueft' | 'geprueft' | 'falsch';

export interface AiSettings {
  id: number;
  model: string;
  monthly_limit_usd: number;
  web_search: boolean;
  /** Aktive Social-Media-Kanäle (Ergänzungen) */
  active_platforms?: string[];
  /** E-Mail an den anderen bei Gelb/Rot und fertigem Paket */
  notify_email?: boolean;
  /** Gemeinsamer Cloud-Ordner für fertige Clip-Videos (Google Drive, OneDrive usw.) */
  cloud_folder_url?: string | null;
  updated_at: string;
}

export interface PromptTemplate {
  id: string;
  key: string;
  name: string;
  description: string | null;
  system_prompt: string;
  user_prompt: string;
  updated_at: string;
}

export interface Citation { url: string; title: string }

export interface StudioRun {
  id: string;
  kind: RunKind;
  topic_id: string | null;
  mode: RunMode;
  status: RunStatus;
  system_prompt: string;
  prompt: string;
  result: string | null;
  citations: Citation[] | null;
  model: string | null;
  cost_usd: number | null;
  error: string | null;
  created_by_email: string | null;
  created_at: string;
  finished_at: string | null;
}

export interface StudioPackage {
  id: string;
  topic_id: string;
  notebook_prompt: string | null;
  guide: string | null;
  run_id: string | null;
  updated_at: string;
}

/** Persönliche Vorbereitung einer Person für ein Thema (Migration 0012). */
export interface StudioGuide {
  id: string;
  topic_id: string;
  member_id: string;
  guide: string;
  run_id: string | null;
  updated_at: string;
}

export interface StudioFact {
  id: string;
  topic_id: string;
  claim: string;
  source_title: string | null;
  source_url: string | null;
  source_date: string | null;
  status: FactStatus;
  checked_by_email: string | null;
  checked_at: string | null;
  run_id: string | null;
  created_at: string;
}

export const FACT_STATUS_LABELS: Record<FactStatus, string> = {
  ungeprueft: 'Ungeprüft',
  geprueft: 'Geprüft',
  falsch: 'Falsch',
};

// --- Reine Funktionen (getestet) ----------------------------------------------

/** Ersetzt {{name}}-Platzhalter. Unbekannte Platzhalter werden leer. */
export function renderTemplate(text: string, vars: Record<string, string>): string {
  return text.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k: string) => vars[k] ?? '');
}

/** Kurzer Titel: nur der Teil vor „ – “, „: “ oder „? “, höchstens 50 Zeichen. */
export function shortTitle(title: string): string {
  const head = title.split(/\s[–-]\s|:\s|\?\s/)[0].trim();
  const t = head.length >= 8 ? head : title.trim();
  return t.length > 50 ? `${t.slice(0, 49).trimEnd()}…` : t;
}

/**
 * Archiv für den Prompt, sparsam: Die bis zu 5 Folgen, die am besten zum
 * Thema passen, mit Kurzbeschreibung; alle anderen nur mit Nummer und
 * Kurztitel in einer Zeile. Die Folge selbst wird nicht aufgeführt.
 * Spart bei 30+ Folgen gut die Hälfte des Prompts.
 */
export function compactArchive(
  topic: Pick<StudioTopic, 'episode_number' | 'title' | 'summary' | 'notes'>,
  archive: Pick<StudioTopic, 'episode_number' | 'title' | 'summary'>[],
  top = 5,
): string {
  const others = archive.filter(a => a.episode_number === null || a.episode_number !== topic.episode_number);
  if (others.length === 0) return '–';
  // Wortstamm grob über die ersten 6 Buchstaben: „Urheberrecht“ passt zu „Urheberrechtsbruch“
  const stems = (text: string) => new Set(tokens(text).map(t => t.slice(0, 6)));
  const q = stems(`${topic.title} ${topic.summary ?? ''} ${topic.notes ?? ''}`);
  const scored = others.map(a => {
    let score = 0;
    for (const t of stems(a.title)) if (q.has(t)) score += 2;
    for (const t of stems(a.summary ?? '')) if (q.has(t)) score += 1;
    return { a, score };
  });
  const best = scored.filter(x => x.score > 0).sort((x, y) => y.score - x.score).slice(0, top).map(x => x.a);
  const rest = others
    .filter(a => !best.includes(a))
    .sort((a, b) => (b.episode_number ?? 0) - (a.episode_number ?? 0));
  const num = (a: { episode_number: number | null }) => (a.episode_number !== null ? `#${a.episode_number} ` : '');
  const lines: string[] = [];
  if (best.length) {
    lines.push('Passend zum Thema:');
    for (const a of best) lines.push(`- ${num(a)}${a.title}${a.summary ? ` – ${a.summary}` : ''}`);
  }
  if (rest.length) {
    lines.push(`${best.length ? 'Weitere' : 'Alle'} Folgen (nur Titel): ${rest.map(a => `${num(a)}${shortTitle(a.title)}`).join(' · ')}`);
  }
  return lines.join('\n');
}

/** Stimmprofil ohne den Hinweis „Entwurf, bitte … ergänzen“ (kostet nur Tokens). */
export function compactVoice(voice: string): string {
  const cleaned = voice.replace(/^Entwurf[^\n]*\n+/i, '').trim();
  return cleaned || '–';
}

export function topicVars(
  topic: Pick<StudioTopic, 'episode_number' | 'title' | 'summary' | 'notes' | 'recording_date'>,
  archive: Pick<StudioTopic, 'episode_number' | 'title' | 'summary'>[],
  stimmprofil: string,
): Record<string, string> {
  return {
    titel: topic.title.trim(),
    nummer: topic.episode_number !== null ? `Folge #${topic.episode_number}: ` : '',
    worum: topic.summary?.trim() || '–',
    notizen: topic.notes?.trim() || '–',
    aufnahme: topic.recording_date ? topic.recording_date.split('-').reverse().join('.') : 'noch offen',
    archiv: compactArchive(topic, archive),
    stimmprofil: compactVoice(stimmprofil),
  };
}

export interface ParsedFact {
  claim: string;
  source_title: string | null;
  source_url: string | null;
  source_date: string | null;
}

export interface ParsedPackage {
  guide: string;
  facts: ParsedFact[];
}

const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

/**
 * Liest das Ergebnis eines Paket-Auftrags. Tolerant gegenüber Code-Blöcken und
 * Text um das JSON herum (kommt bei eingefügten Chat-Antworten häufig vor).
 * Ist kein JSON zu finden, wird der ganze Text als Leitfaden übernommen.
 */
export function parsePackageResult(text: string): ParsedPackage {
  const raw = text.trim();
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start >= 0 && end > start) {
    try {
      const j = JSON.parse(raw.slice(start, end + 1)) as { leitfaden?: unknown; fakten?: unknown };
      const facts: ParsedFact[] = [];
      for (const f of Array.isArray(j.fakten) ? j.fakten : []) {
        const o = (f ?? {}) as Record<string, unknown>;
        const claim = typeof o.aussage === 'string' ? o.aussage.trim() : '';
        if (!claim) continue;
        const url = typeof o.url === 'string' ? o.url.trim() : '';
        const date = typeof o.datum === 'string' ? o.datum.trim() : '';
        facts.push({
          claim,
          source_title: typeof o.quelle === 'string' && o.quelle.trim() ? o.quelle.trim() : null,
          // nur http(s): verhindert javascript:-Links beim Anzeigen
          // „www.…“ ohne https:// wird ergänzt, damit der Link anklickbar ist
          source_url: normalizeUrl(url),
          source_date: isDate(date) ? date : null,
        });
      }
      if (typeof j.leitfaden === 'string' || facts.length) {
        return { guide: typeof j.leitfaden === 'string' ? j.leitfaden.trim() : '', facts };
      }
    } catch {
      // kein gültiges JSON: unten als Text übernehmen
    }
  }
  return { guide: raw, facts: [] };
}

/** Kompletter Text für den lokalen Modus (in jeden Chat einfügbar). */
export function localPromptText(systemPrompt: string, prompt: string): string {
  return systemPrompt.trim() ? `${systemPrompt.trim()}\n\n---\n\n${prompt}` : prompt;
}

// --- Datenzugriff ------------------------------------------------------------

export const loadSettings = () => repo.get<AiSettings>('studio_ai_settings', { id: 1 });

export async function saveSettings(
  patch: Partial<Pick<AiSettings, 'active_platforms' | 'notify_email' | 'cloud_folder_url'>>,
) {
  const clean: Record<string, unknown> = { ...patch };
  if ('cloud_folder_url' in patch) {
    const url = patch.cloud_folder_url?.trim() || null;
    if (url && !/^https?:\/\//i.test(url)) {
      throw new Error('Der Cloud-Ordner-Link muss mit http:// oder https:// beginnen.');
    }
    clean.cloud_folder_url = url;
  }
  const email = await repo.userEmail();
  return repo.update<AiSettings>('studio_ai_settings', { id: 1 }, {
    ...clean, updated_at: new Date().toISOString(), updated_by_email: email,
  });
}

export const loadTemplates = () => repo.list<PromptTemplate>('studio_prompt_templates', { order: 'name' });

export async function saveTemplate(id: string, patch: Pick<PromptTemplate, 'system_prompt' | 'user_prompt'>) {
  const email = await repo.userEmail();
  return repo.update<PromptTemplate>('studio_prompt_templates', { id }, {
    ...patch, updated_at: new Date().toISOString(), updated_by_email: email,
  });
}

export const loadPackage = (topicId: string) => repo.get<StudioPackage>('studio_packages', { topic_id: topicId });
export const loadFacts = (topicId: string) =>
  repo.list<StudioFact>('studio_facts', { eq: { topic_id: topicId }, order: 'created_at' });
export const loadRuns = (topicId: string) =>
  repo.list<StudioRun>('studio_runs', { eq: { topic_id: topicId }, order: 'created_at', ascending: false, limit: 20 });
export const loadRun = (id: string) => repo.get<StudioRun>('studio_runs', { id });

export const loadGuides = (topicId: string) =>
  repo.list<StudioGuide>('studio_guides', { eq: { topic_id: topicId } });

export const saveGuide = (topicId: string, memberId: string, guide: string) =>
  repo.upsert<StudioGuide>('studio_guides', {
    topic_id: topicId, member_id: memberId, guide, updated_at: new Date().toISOString(),
  }, 'topic_id,member_id');

/**
 * Legt einen Vorbereitungs-Auftrag an; der Prompt wird hier aus der Vorlage gebaut.
 * person/partner: wer den Auftrag startet und wer die andere Vorbereitung bekommt.
 */
export async function createPackageRun(
  topic: StudioTopic,
  archive: StudioTopic[],
  mode: RunMode,
  people: { person: string; partner: string } = { person: 'Patrick', partner: 'Tobias' },
): Promise<StudioRun> {
  const templates = await loadTemplates();
  const tpl = templates.find(t => t.key === 'paket');
  if (!tpl) throw new Error('Vorlage „paket“ fehlt. Bitte die Migration für Stufe 2 ausführen.');
  const voice = templates.find(t => t.key === 'stimmprofil')?.user_prompt ?? '';
  const vars = { ...topicVars(topic, archive, voice), person: people.person, partner: people.partner };
  return repo.insert<StudioRun>('studio_runs', {
    kind: 'paket',
    topic_id: topic.id,
    mode,
    system_prompt: renderTemplate(tpl.system_prompt, vars),
    prompt: renderTemplate(tpl.user_prompt, vars),
  });
}

/** Server-Modus: KI-Auftrag auf dem Server ausführen lassen (OpenRouter); liefert den aktualisierten Auftrag. */
export async function executeOnServer(run: StudioRun): Promise<StudioRun> {
  const res = await repo.invoke('studio-ai', { run_id: run.id });
  if (res === null) throw new Error('Der Server-Modus ist hier nicht verfügbar. Bitte den lokalen Modus nutzen.');
  const updated = await loadRun(run.id);
  if (res.error && (!updated || updated.status !== 'fertig')) throw new Error(res.error);
  if (!updated) throw new Error('Auftrag nicht gefunden');
  return updated;
}

/** Lokaler Modus: eingefügtes Ergebnis speichern. */
/** Auftrag neu laden, z. B. wenn der Claude-Connector eine Antwort hinterlegt hat. */
export const reloadRun = (id: string) => repo.get<StudioRun>('studio_runs', { id });

export async function completeLocalRun(run: StudioRun, resultText: string): Promise<StudioRun> {
  if (!resultText.trim()) throw new Error('Bitte das Ergebnis aus dem Chat einfügen.');
  return repo.update<StudioRun>('studio_runs', { id: run.id }, {
    status: 'fertig', result: resultText, model: 'lokal (Chat)', finished_at: new Date().toISOString(),
  });
}

/** Lokalen Auftrag verwerfen, samt älteren offenen derselben Art. Es gibt kein Löschen (Kostenprotokoll). */
export async function discardLocalRun(run: StudioRun): Promise<void> {
  const open = await repo.list<StudioRun>('studio_runs', { eq: { kind: run.kind, mode: 'lokal', status: 'offen' } });
  for (const r of open.filter(r => r.topic_id === run.topic_id && r.created_by_email === run.created_by_email)) {
    await repo.update('studio_runs', { id: r.id }, { status: 'fehler', error: 'Verworfen', finished_at: new Date().toISOString() });
  }
}

/**
 * Übernimmt ein fertiges Vorbereitungs-Ergebnis: den Text als persönliche Vorbereitung von memberId,
 * NotebookLM-Prompt ins Paket, Fakten als neue, ungeprüfte Einträge (bestehende bleiben erhalten).
 */
export async function applyPackageRun(topic: StudioTopic, archive: StudioTopic[], run: StudioRun, memberId: string) {
  if (run.status !== 'fertig' || !run.result) throw new Error('Auftrag ist noch nicht fertig');
  const parsed = parsePackageResult(run.result);
  const pkg = await repo.upsert<StudioPackage>('studio_packages', {
    topic_id: topic.id,
    notebook_prompt: buildNotebookPrompt(topic, archive),
    run_id: run.id,
    updated_at: new Date().toISOString(),
  }, 'topic_id');
  const guide = await repo.upsert<StudioGuide>('studio_guides', {
    topic_id: topic.id, member_id: memberId, guide: parsed.guide, run_id: run.id, updated_at: new Date().toISOString(),
  }, 'topic_id,member_id');
  await repo.insertMany('studio_facts', parsed.facts.map(f => ({ ...f, topic_id: topic.id, run_id: run.id })));
  notify('paket', topic.id);
  return { pkg, guide, factCount: parsed.facts.length };
}

export async function savePackageGuide(topicId: string, guide: string) {
  return repo.upsert<StudioPackage>('studio_packages', {
    topic_id: topicId, guide, updated_at: new Date().toISOString(),
  }, 'topic_id');
}

export async function addFact(topicId: string, f: ParsedFact) {
  return repo.insert<StudioFact>('studio_facts', { ...f, topic_id: topicId });
}

export async function setFactStatus(id: string, status: FactStatus) {
  const email = await repo.userEmail();
  return repo.update<StudioFact>('studio_facts', { id }, {
    status,
    checked_by_email: status === 'ungeprueft' ? null : email,
    checked_at: status === 'ungeprueft' ? null : new Date().toISOString(),
  });
}

export const deleteFact = (id: string) => repo.remove('studio_facts', { id });
