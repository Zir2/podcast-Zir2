import { supabase } from '../lib/supabase';
import { repo } from './repo';

export type SegmentSource = 'einzelspur' | 'srt' | 'hand';

export interface Segment {
  start_ms: number;
  end_ms: number;
  speaker: string | null;
  text: string;
}

export interface StoredSegment extends Segment {
  id: string;
  topic_id: string;
  source: SegmentSource;
}

// --- Reine Funktionen (getestet) ----------------------------------------------

const TIME = /(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})/;
const toMs = (m: RegExpMatchArray) => ((+m[1] * 60 + +m[2]) * 60 + +m[3]) * 1000 + +m[4].padEnd(3, '0');

/** Liest SRT oder WebVTT. Mehrzeilige Texte werden zu einer Zeile zusammengefasst. */
export function parseSrt(text: string, speaker: string | null = null): Segment[] {
  const out: Segment[] = [];
  const blocks = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split(/\n\s*\n/);
  for (const block of blocks) {
    const lines = block.split('\n').map(l => l.trim()).filter(Boolean);
    const i = lines.findIndex(l => l.includes('-->'));
    if (i < 0) continue;
    const [a, b] = lines[i].split('-->');
    const ma = a.match(TIME);
    const mb = b?.match(TIME);
    if (!ma || !mb) continue;
    const t = lines.slice(i + 1).join(' ').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    if (!t) continue;
    const start = toMs(ma);
    out.push({ start_ms: start, end_ms: Math.max(start, toMs(mb)), speaker, text: t });
  }
  return out;
}

/** Führt die Spuren mehrerer Sprecher zeitlich zusammen. */
export function mergeTracks(tracks: Segment[][]): Segment[] {
  return tracks.flat().sort((x, y) => x.start_ms - y.start_ms || x.end_ms - y.end_ms);
}

export function fmtTime(ms: number): string {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(sec).padStart(2, '0');
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

const srtTime = (ms: number) => {
  const v = Math.max(0, Math.round(ms));
  const h = Math.floor(v / 3600000);
  const m = Math.floor((v % 3600000) / 60000);
  const sec = Math.floor((v % 60000) / 1000);
  const p = (n: number, l = 2) => String(n).padStart(l, '0');
  return `${p(h)}:${p(m)}:${p(sec)},${p(v % 1000, 3)}`;
};

/** Erzeugt eine SRT-Datei (Untertitel mit Zeitangaben); Sprecher stehen vor dem Text. */
export function toSrt(segments: Segment[]): string {
  return [...segments]
    .sort((x, y) => x.start_ms - y.start_ms)
    .map((s, i) => `${i + 1}\r\n${srtTime(s.start_ms)} --> ${srtTime(Math.max(s.end_ms, s.start_ms))}\r\n${s.speaker ? `${s.speaker}: ` : ''}${s.text}\r\n`)
    .join('\r\n');
}

/** Dateiname ohne Sonderzeichen, z. B. "folge-12-ki-und-arbeit". */
export function transcriptFileBase(episodeNumber: number | null, title: string): string {
  const slug = title.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  const nr = episodeNumber !== null ? `folge-${String(episodeNumber).padStart(2, '0')}` : 'transkript';
  return slug ? `${nr}-${slug}` : nr;
}

/** "12:34", "1:02:03" oder Sekunden -> Millisekunden; null, wenn nicht lesbar. */
export function parseClock(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v) && v >= 0) return Math.round(v * 1000);
  if (typeof v !== 'string') return null;
  const p = v.trim().split(':').map(Number);
  if (p.length < 2 || p.length > 3 || p.some(n => !Number.isFinite(n) || n < 0)) return null;
  const [h, m, s] = p.length === 3 ? p : [0, ...p];
  return Math.round(((h * 60 + m) * 60 + s) * 1000);
}

export interface Turn {
  start_ms: number;
  speaker: string | null;
  text: string;
}

/**
 * Fasst aufeinanderfolgende Abschnitte desselben Sprechers zu Redebeiträgen zusammen.
 * Ohne Sprecherangabe (`null`) wird nur in kurzen ~30s-Fenstern gebündelt, damit
 * Zeitmarken für Kapitel und Clips erhalten bleiben.
 */
export function toTurns(segments: Segment[]): Turn[] {
  const turns: Turn[] = [];
  for (const s of segments) {
    const last = turns[turns.length - 1];
    const sameNamed = s.speaker !== null && last?.speaker === s.speaker;
    const sameUnnamedWindow =
      s.speaker === null &&
      last?.speaker === null &&
      s.start_ms - last.start_ms < 30_000 &&
      last.text.length + s.text.length < 600;
    if (last && (sameNamed || sameUnnamedWindow)) last.text += ` ${s.text}`;
    else turns.push({ start_ms: s.start_ms, speaker: s.speaker, text: s.text });
  }
  return turns;
}

function buildSpeakerMatcher(speakers: string[] = []) {
  const map = new Map<string, string>();
  for (const name of ['Patrick', 'Tobias', 'Gast', ...speakers]) {
    const trimmed = name.trim();
    if (trimmed) map.set(trimmed.toLowerCase(), trimmed);
  }
  return (line: string): { speaker: string | null; text: string } => {
    const m = line.match(/^([^:\n]{1,30}):\s+([\s\S]+)$/);
    if (!m) return { speaker: null, text: line.trim() };
    const rawName = m[1].trim();
    const known = map.get(rawName.toLowerCase());
    if (known) return { speaker: known, text: m[2].trim() };
    if (/^(sprecher|speaker|host|gast)\s*\d*$/i.test(rawName)) {
      return { speaker: rawName, text: m[2].trim() };
    }
    return { speaker: null, text: line.trim() };
  };
}

function splitLongBlock(text: string, maxChars = 420): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];
  const sentences = clean.split(/(?<=[.!?])\s+/).filter(Boolean);
  const chunks: string[] = [];
  let current = '';
  for (const sentence of sentences) {
    if (sentence.length > maxChars * 1.4) {
      if (current) { chunks.push(current); current = ''; }
      const words = sentence.split(/\s+/);
      let part = '';
      for (const w of words) {
        if (part && part.length + 1 + w.length > maxChars) { chunks.push(part); part = w; }
        else part = part ? `${part} ${w}` : w;
      }
      if (part) chunks.push(part);
      continue;
    }
    if (current && current.length + 1 + sentence.length > maxChars) {
      chunks.push(current);
      current = sentence;
    } else {
      current = current ? `${current} ${sentence}` : sentence;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

/**
 * Liest ein beliebiges eingefügtes oder geladenes Transkript:
 * 1. SRT / WebVTT (mit `-->`), inkl. Erkennung von `Patrick: ...` am Zeilenanfang
 * 2. Zeilen mit Zeitmarken wie `[12:34] Patrick: Text` oder `00:12:34 Text`
 * 3. Freier Text / Absätze (mit oder ohne `Patrick:` / `Tobias:`) — schätzt Zeitmarken
 *    anhand der Wortanzahl über die Folgendauer (oder ~150 Wörter/Minute).
 */
export function parseTranscriptText(
  raw: string,
  opts: { speakers?: string[]; durationMinutes?: number | null } = {},
): Segment[] {
  const clean = raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
  if (!clean) return [];
  const matchSpeaker = buildSpeakerMatcher(opts.speakers);

  // 1. SRT oder WebVTT
  const srt = parseSrt(clean, null);
  if (srt.length > 0) {
    return srt.map(s => {
      if (s.speaker) return s;
      const sp = matchSpeaker(s.text);
      return sp.speaker && sp.text ? { ...s, speaker: sp.speaker, text: sp.text } : s;
    });
  }

  // 2. Zeilen mit Zeitmarken am Anfang: [00:12] oder 1:02:03
  const lines = clean.split('\n');
  const timeLine = /^\s*[[(]?(\d{1,2}:\d{2}(?::\d{2})?)[\])]?\s*(?:[-–·]\s*)?(.+)$/;
  const nonEmpty = lines.map(l => l.trim()).filter(Boolean);
  const timedHits = nonEmpty.filter(l => {
    const m = l.match(timeLine);
    return m ? parseClock(m[1]) !== null : false;
  });
  if (timedHits.length >= 2 || (nonEmpty.length === 1 && timedHits.length === 1)) {
    const items: { start_ms: number; speaker: string | null; text: string }[] = [];
    for (const line of nonEmpty) {
      const m = line.match(timeLine);
      const ms = m ? parseClock(m[1]) : null;
      if (m && ms !== null) {
        const sp = matchSpeaker(m[2]);
        if (sp.text) items.push({ start_ms: ms, speaker: sp.speaker, text: sp.text });
      } else if (items.length > 0) {
        items[items.length - 1].text += ` ${line}`;
      }
    }
    items.sort((a, b) => a.start_ms - b.start_ms);
    const targetEnd = opts.durationMinutes && opts.durationMinutes > 0 ? Math.round(opts.durationMinutes * 60_000) : 0;
    return items.map((item, idx) => {
      const words = item.text.split(/\s+/).filter(Boolean).length || 1;
      const nextStart = items[idx + 1]?.start_ms;
      const fallbackEnd = Math.max(targetEnd, item.start_ms + Math.max(2000, words * 400));
      return {
        start_ms: item.start_ms,
        end_ms: Math.max(item.start_ms, nextStart ?? fallbackEnd),
        speaker: item.speaker,
        text: item.text.replace(/\s+/g, ' ').trim(),
      };
    });
  }

  // 3. Reiner Text (Absätze oder Sprecherzeilen ohne Zeitmarken)
  const blocks: { speaker: string | null; text: string }[] = [];
  let currentSpeaker: string | null = null;
  let buffer: string[] = [];
  const flush = () => {
    const joined = buffer.join(' ').replace(/\s+/g, ' ').trim();
    if (joined) {
      for (const chunk of splitLongBlock(joined)) {
        blocks.push({ speaker: currentSpeaker, text: chunk });
      }
    }
    buffer = [];
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flush();
      currentSpeaker = null;
      continue;
    }
    const sp = matchSpeaker(line);
    if (sp.speaker) {
      flush();
      currentSpeaker = sp.speaker;
      if (sp.text) buffer.push(sp.text);
    } else {
      buffer.push(line);
    }
  }
  flush();

  if (blocks.length === 0) return [];
  const weights = blocks.map(b => Math.max(1, b.text.split(/\s+/).filter(Boolean).length));
  const totalWords = weights.reduce((a, b) => a + b, 0);
  const totalMs =
    opts.durationMinutes && opts.durationMinutes > 0
      ? Math.round(opts.durationMinutes * 60_000)
      : Math.max(blocks.length * 1000, totalWords * 400);

  let seenWords = 0;
  return blocks.map((b, idx) => {
    const start_ms = Math.round((seenWords / totalWords) * totalMs);
    seenWords += weights[idx];
    const end_ms = Math.max(start_ms, Math.round((seenWords / totalWords) * totalMs));
    return { start_ms, end_ms, speaker: b.speaker, text: b.text };
  });
}

/** Liest die nachgetragenen Transkripte aus supabase/seed/transkripte_fehlende_folgen.sql. */
export function parseSeedTranscriptsSql(sql: string): Map<number, string> {
  const out = new Map<number, string>();
  const re = /\$tx\$([\s\S]*?)\$tx\$\s*FROM episodes e\s*WHERE e\.episode\s*=\s*(\d+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(sql))) {
    const text = m[1].trim();
    const ep = Number(m[2]);
    if (text && Number.isFinite(ep)) out.set(ep, text);
  }
  return out;
}

/** Kompakte Fassung für die KI: "[mm:ss] Sprecher: Text" pro Redebeitrag. */
export function transcriptForPrompt(segments: Segment[]): string {
  return toTurns(segments)
    .map(t => `[${fmtTime(t.start_ms)}] ${t.speaker ?? 'Sprecher'}: ${t.text}`)
    .join('\n');
}

/** Fassung für die Webseite (Tabelle episode_transcriptions). */
export function transcriptForWebsite(segments: Segment[]): string {
  const turns = toTurns(segments);
  const anySpeaker = turns.some(t => t.speaker);
  return turns.map(t => (anySpeaker && t.speaker ? `${t.speaker}: ${t.text}` : t.text)).join('\n\n');
}

const normText = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Prüft, ob ein Zitat (ohne Satzzeichen, Groß/klein egal) wörtlich im Transkript steht. */
export function quoteInTranscript(quote: string, segments: Segment[]): boolean {
  const q = normText(quote);
  if (q.length < 8) return false;
  return normText(segments.map(s => s.text).join(' ')).includes(q);
}

// --- Datenzugriff ------------------------------------------------------------

export const loadSegments = (topicId: string) =>
  repo.list<StoredSegment>('studio_transcript_segments', { eq: { topic_id: topicId }, order: 'start_ms' });

/** Ersetzt das gespeicherte Transkript eines Themas vollständig. */
export async function replaceSegments(topicId: string, segments: Segment[], source: SegmentSource) {
  await repo.remove('studio_transcript_segments', { topic_id: topicId });
  const rows = segments.map(s => ({ ...s, topic_id: topicId, source }));
  for (let i = 0; i < rows.length; i += 500) await repo.insertMany('studio_transcript_segments', rows.slice(i, i + 500));
}

export const setSegmentSpeaker = (id: string, speaker: string | null) =>
  repo.update<StoredSegment>('studio_transcript_segments', { id }, { speaker, source: 'hand' });

/** Übernimmt das Transkript in die öffentliche Tabelle der Webseite (überschreibt dort). */
export async function publishTranscript(episodeNumber: number, segments: Segment[]) {
  const ep = await repo.get<{ id: string }>('episodes', { episode: episodeNumber });
  if (!ep) throw new Error(`Folge #${episodeNumber} ist noch nicht in der Tabelle episodes (erst nach dem RSS-Sync).`);
  await repo.upsert('episode_transcriptions', {
    episode_id: ep.id, transcription_text: transcriptForWebsite(segments), updated_at: new Date().toISOString(),
  }, 'episode_id');
}

export interface AvailableTranscriptEpisode {
  episode: number;
  title: string;
  durationMinutes: number | null;
}

let seedTranscriptCache: Promise<Map<number, string>> | null = null;
function loadSeedTranscripts(): Promise<Map<number, string>> {
  seedTranscriptCache ??= import('../../supabase/seed/transkripte_fehlende_folgen.sql?raw')
    .then(m => parseSeedTranscriptsSql(m.default))
    .catch(() => new Map<number, string>());
  return seedTranscriptCache;
}

/** Listet alle bisherigen Folgen auf, zu denen bereits ein Transkript (Webseite oder Seed) vorliegt. */
export async function listEpisodesWithTranscripts(
  fallbackTopics: { episode_number: number | null; title: string; duration_minutes: number | null }[] = [],
): Promise<AvailableTranscriptEpisode[]> {
  const byNumber = new Map<number, AvailableTranscriptEpisode>();
  const topicMeta = new Map(
    fallbackTopics
      .filter((t): t is { episode_number: number; title: string; duration_minutes: number | null } => t.episode_number !== null)
      .map(t => [t.episode_number, t]),
  );

  try {
    const [eps, trs] = await Promise.all([
      supabase.from('episodes').select('id, episode, title, duration_minutes').eq('is_preview', false),
      supabase.from('episode_transcriptions').select('episode_id'),
    ]);
    if (!eps.error && !trs.error) {
      const hasTr = new Set((trs.data ?? []).map(t => String(t.episode_id)));
      for (const e of eps.data ?? []) {
        const nr = Number(e.episode);
        if (hasTr.has(String(e.id)) && Number.isFinite(nr)) {
          byNumber.set(nr, {
            episode: nr,
            title: String(e.title ?? topicMeta.get(nr)?.title ?? `Folge #${nr}`),
            durationMinutes: typeof e.duration_minutes === 'number' ? e.duration_minutes : (topicMeta.get(nr)?.duration_minutes ?? null),
          });
        }
      }
    }
  } catch {
    // Offline oder ohne Supabase-Verbindung: Fallback auf Seed-Datei unten
  }

  const seed = await loadSeedTranscripts();
  for (const nr of seed.keys()) {
    if (!byNumber.has(nr)) {
      const meta = topicMeta.get(nr);
      byNumber.set(nr, {
        episode: nr,
        title: meta?.title ?? `Folge #${nr}`,
        durationMinutes: meta?.duration_minutes ?? null,
      });
    }
  }

  return [...byNumber.values()].sort((a, b) => b.episode - a.episode);
}

/** Lädt ein vorhandenes Transkript einer bestehenden Folge (zuerst lokal/Webseite, dann Seed-Datei). */
export async function loadExistingEpisodeTranscript(
  episodeNumber: number,
): Promise<{ text: string; durationMinutes: number | null; origin: 'webseite' | 'seed' } | null> {
  try {
    const localEp = await repo.get<{ id: string; duration_minutes?: number | null }>('episodes', { episode: episodeNumber });
    if (localEp) {
      const localTr = await repo.get<{ transcription_text?: string }>('episode_transcriptions', { episode_id: localEp.id });
      if (localTr?.transcription_text?.trim()) {
        return { text: localTr.transcription_text.trim(), durationMinutes: localEp.duration_minutes ?? null, origin: 'webseite' };
      }
    }
  } catch {
    // Im lokalen Demo-Modus existiert die Tabelle episodes evtl. noch nicht im Browser-Speicher
  }

  let supaDuration: number | null = null;
  try {
    const { data: ep } = await supabase
      .from('episodes')
      .select('id, duration_minutes')
      .eq('episode', episodeNumber)
      .maybeSingle();
    if (ep) {
      supaDuration = typeof ep.duration_minutes === 'number' ? ep.duration_minutes : null;
      const { data: tr } = await supabase
        .from('episode_transcriptions')
        .select('transcription_text')
        .eq('episode_id', ep.id)
        .maybeSingle();
      if (tr?.transcription_text?.trim()) {
        return { text: String(tr.transcription_text).trim(), durationMinutes: supaDuration, origin: 'webseite' };
      }
    }
  } catch {
    // Weiter mit Seed-Fallback
  }

  const seed = await loadSeedTranscripts();
  const seedText = seed.get(episodeNumber);
  if (seedText?.trim()) {
    return { text: seedText.trim(), durationMinutes: supaDuration, origin: 'seed' };
  }

  return null;
}
