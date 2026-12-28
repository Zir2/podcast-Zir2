import { repo } from './repo';
import { loadTemplates, renderTemplate, type RunMode, type StudioPackage, type StudioRun } from './ai';
import { parseClock, quoteInTranscript, transcriptForPrompt, type Segment } from './transcript';
import type { StudioTopic } from './types';

export type ClipStatus = 'vorschlag' | 'freigegeben' | 'verworfen';

export interface StudioClip {
  id: string;
  topic_id: string;
  kind: string | null;
  start_ms: number | null;
  end_ms: number | null;
  hook: string | null;
  headline: string | null;
  quote: string | null;
  quote_verified: boolean;
  reason: string | null;
  outro: string | null;
  status: ClipStatus;
  video_prompt: string | null;
  video_url: string | null;
  run_id: string | null;
  created_at: string;
}

export interface ParsedShownotes {
  titles: string[];
  description: string;
  chapters: string;
  tags: string;
}

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

function jsonFrom(text: string): Record<string, unknown> {
  const a = text.indexOf('{');
  const b = text.lastIndexOf('}');
  if (a < 0 || b <= a) throw new Error('Im Ergebnis wurde kein JSON gefunden.');
  try {
    return JSON.parse(text.slice(a, b + 1));
  } catch {
    throw new Error('Das Ergebnis ist kein gültiges JSON. Bitte die Antwort vollständig einfügen.');
  }
}

export function parseShownotes(text: string): ParsedShownotes {
  const j = jsonFrom(text);
  const chapters = (Array.isArray(j.kapitel) ? j.kapitel : [])
    .map(k => (k ?? {}) as Record<string, unknown>)
    .map(k => ({ ms: parseClock(k.zeit), title: str(k.titel) }))
    .filter(k => k.ms !== null && k.title)
    .sort((x, y) => (x.ms as number) - (y.ms as number));
  const fmt = (ms: number) => {
    const s = Math.floor(ms / 1000);
    const h = Math.floor(s / 3600);
    const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
    const ss = String(s % 60).padStart(2, '0');
    return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
  };
  return {
    titles: (Array.isArray(j.titel) ? j.titel : []).map(str).filter(Boolean).slice(0, 5),
    description: str(j.beschreibung),
    chapters: chapters.map(c => `${fmt(c.ms as number)} ${c.title}`).join('\n'),
    tags: (Array.isArray(j.tags) ? j.tags : []).map(str).filter(Boolean).join(', '),
  };
}

export interface ParsedClips {
  clips: Omit<StudioClip, 'id' | 'topic_id' | 'status' | 'video_url' | 'run_id' | 'created_at'>[];
  cutPlan: string;
}

export function parseClips(text: string, segments: Segment[]): ParsedClips {
  const j = jsonFrom(text);
  const clips = (Array.isArray(j.clips) ? j.clips : [])
    .map(c => (c ?? {}) as Record<string, unknown>)
    .map(c => {
      const start = parseClock(c.start);
      let end = parseClock(c.ende);
      if (start !== null && end !== null && end < start) end = null;
      const quote = str(c.zitat);
      return {
        kind: str(c.art) || null,
        start_ms: start,
        end_ms: end,
        hook: str(c.aufhaenger) || null,
        headline: str(c.ueberschrift) || null,
        quote: quote || null,
        quote_verified: quote ? quoteInTranscript(quote, segments) : false,
        reason: str(c.warum) || null,
        outro: str(c.schluss) || null,
        // nur im gemeinsamen Auftrag „Nachbereitung“ dabei, sonst leer
        video_prompt: str(c.video_prompt) || null,
      };
    })
    .filter(c => c.headline || c.quote || c.hook);
  return { clips, cutPlan: str(j.schnittplan) };
}

// --- Aufträge ----------------------------------------------------------------

async function createRun(kind: 'shownotes' | 'clips' | 'nachbereitung', topic: StudioTopic, segments: Segment[], mode: RunMode) {
  if (segments.length === 0) throw new Error('Erst das Transkript hochladen.');
  const templates = await loadTemplates();
  const tpl = templates.find(t => t.key === kind);
  if (!tpl) throw new Error(`Vorlage „${kind}“ fehlt. Bitte die Migration für Stufe 4 ausführen.`);
  const vars = {
    titel: topic.title,
    nummer: topic.episode_number !== null ? `#${topic.episode_number} ` : '',
    worum: topic.summary?.trim() || '–',
    transkript: transcriptForPrompt(segments),
    stimmprofil: templates.find(t => t.key === 'stimmprofil')?.user_prompt.trim() || '–',
  };
  return repo.insert<StudioRun>('studio_runs', {
    kind, topic_id: topic.id, mode,
    system_prompt: renderTemplate(tpl.system_prompt, vars),
    prompt: renderTemplate(tpl.user_prompt, vars),
  });
}

export const createShownotesRun = (t: StudioTopic, s: Segment[], m: RunMode) => createRun('shownotes', t, s, m);
export const createClipsRun = (t: StudioTopic, s: Segment[], m: RunMode) => createRun('clips', t, s, m);

/**
 * Ein Auftrag für alles nach der Aufnahme: Shownotes, Kapitel, Tags, Clips mit Video-Prompt und Schnittplan.
 * Das Transkript geht dabei nur einmal an die KI. Fehlt eine Gast-Einwilligung, entstehen nur die Shownotes.
 */
export const createNachbereitungRun = (t: StudioTopic, s: Segment[], m: RunMode, clipsAllowed: boolean) =>
  createRun(clipsAllowed ? 'nachbereitung' : 'shownotes', t, s, m);

/** Übernimmt Shownotes und – beim gemeinsamen Auftrag – die Clips samt Video-Prompts und Schnittplan. */
export async function applyNachbereitungRun(topicId: string, run: StudioRun, segments: Segment[]) {
  await applyShownotesRun(topicId, run);
  if (run.kind !== 'nachbereitung') return { clips: 0, unverified: 0 };
  const p = await applyClipsRun(topicId, run, segments);
  return { clips: p.clips.length, unverified: p.clips.filter(c => !c.quote_verified).length };
}

export async function applyShownotesRun(topicId: string, run: StudioRun) {
  if (run.status !== 'fertig' || !run.result) throw new Error('Auftrag ist noch nicht fertig');
  const p = parseShownotes(run.result);
  return repo.upsert<StudioPackage & PackageExtra>('studio_packages', {
    topic_id: topicId, title_options: p.titles, description: p.description, chapters: p.chapters, tags: p.tags,
    updated_at: new Date().toISOString(),
  }, 'topic_id');
}

/** Neue Clips kommen dazu; bisherige Vorschläge bleiben, freigegebene werden nie angefasst. */
export async function applyClipsRun(topicId: string, run: StudioRun, segments: Segment[]) {
  if (run.status !== 'fertig' || !run.result) throw new Error('Auftrag ist noch nicht fertig');
  const p = parseClips(run.result, segments);
  await repo.insertMany('studio_clips', p.clips.map(c => ({ ...c, topic_id: topicId, run_id: run.id })));
  if (p.cutPlan) {
    await repo.upsert('studio_packages', { topic_id: topicId, cut_plan: p.cutPlan, updated_at: new Date().toISOString() }, 'topic_id');
  }
  return p;
}

export interface PackageExtra {
  title_options: string[] | null;
  description: string | null;
  chapters: string | null;
  tags: string | null;
  cut_plan: string | null;
}

export const loadClips = (topicId: string) =>
  repo.list<StudioClip>('studio_clips', { eq: { topic_id: topicId }, order: 'start_ms' });

export const setClipStatus = (id: string, status: ClipStatus) =>
  repo.update<StudioClip>('studio_clips', { id }, { status });

export const deleteClip = (id: string) => repo.remove('studio_clips', { id });

export async function savePackageFields(topicId: string, fields: Partial<PackageExtra>) {
  return repo.upsert<StudioPackage & PackageExtra>('studio_packages', {
    topic_id: topicId, ...fields, updated_at: new Date().toISOString(),
  }, 'topic_id');
}

/**
 * Macht aus kommagetrennten Suchbegriffen Hashtags für Social Media:
 * „Künstliche Intelligenz, KI-Gesetz“ → „#KünstlicheIntelligenz #KIGesetz“.
 * Leerzeichen und Satzzeichen fallen weg, Wortanfänge werden groß (besser lesbar).
 */
export function toHashtags(tags: string): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of tags.split(/[,;\n]/)) {
    const words = raw.replace(/^#+/, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    if (words.length === 0) continue;
    const tag = words.map(w => w.charAt(0).toUpperCase() + w.slice(1)).join('');
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(`#${tag}`);
  }
  return out.join(' ');
}
