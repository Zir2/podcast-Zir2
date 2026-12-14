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

/** Fasst aufeinanderfolgende Abschnitte desselben Sprechers zu Redebeiträgen zusammen. */
export function toTurns(segments: Segment[]): Turn[] {
  const turns: Turn[] = [];
  for (const s of segments) {
    const last = turns[turns.length - 1];
    if (last && last.speaker === s.speaker) last.text += ` ${s.text}`;
    else turns.push({ start_ms: s.start_ms, speaker: s.speaker, text: s.text });
  }
  return turns;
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
