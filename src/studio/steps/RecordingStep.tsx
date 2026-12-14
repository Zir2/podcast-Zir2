import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Globe, Plus, Save, Upload, X } from 'lucide-react';
import type { StudioTopic } from '../types';
import {
  fmtTime, loadSegments, mergeTracks, parseSrt, publishTranscript, replaceSegments, setSegmentSpeaker,
  StoredSegment, toSrt, transcriptFileBase, transcriptForWebsite, type Segment,
} from '../transcript';
import { download } from '../studioService';
import { btn, card, errorText, input } from './ui';
import Notice from './Notice';

const PAGE = 80;
interface TrackRow { speaker: string; file: File | null }

/** Schritt 3: Text der Aufnahme hochladen, Sprecher zuordnen, auf die Webseite übernehmen. */
export default function RecordingStep({ topic, speakers, onChanged }: { topic: StudioTopic; speakers: string[]; onChanged: () => void }) {
  const [segments, setSegments] = useState<StoredSegment[]>([]);
  const [tracks, setTracks] = useState<TrackRow[]>(speakers.slice(0, 2).map(s => ({ speaker: s, file: null })));
  const [preview, setPreview] = useState<Segment[] | null>(null);
  const [shown, setShown] = useState(PAGE);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const reload = useCallback(async () => setSegments(await loadSegments(topic.id)), [topic.id]);
  useEffect(() => { reload().catch(e => setError(errorText(e))); }, [reload]);

  const allSpeakers = useMemo(
    () => [...new Set([...speakers, ...segments.map(s => s.speaker).filter((s): s is string => !!s)])],
    [speakers, segments],
  );
  const act = async (fn: () => Promise<void>) => {
    setBusy(true); setError(null); setNotice(null);
    try { await fn(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };

  const readTracks = () => act(async () => {
    const chosen = tracks.filter(t => t.file);
    if (!chosen.length) throw new Error('Bitte mindestens eine Datei auswählen.');
    const parsed = await Promise.all(chosen.map(async t => parseSrt(await t.file!.text(), t.speaker.trim() || null)));
    const empty = chosen.filter((_, i) => parsed[i].length === 0).map(t => t.file!.name);
    if (empty.length) throw new Error(`In ${empty.join(', ')} wurden keine Zeitangaben gefunden. Es muss eine .srt- oder .vtt-Datei sein.`);
    setPreview(mergeTracks(parsed));
  });

  const save = () => act(async () => {
    if (!preview) return;
    if (segments.length && !window.confirm('Der bisher gespeicherte Text dieser Folge wird ersetzt. Weiter?')) return;
    await replaceSegments(topic.id, preview, preview.some(s => s.speaker) ? 'einzelspur' : 'srt');
    setPreview(null);
    setTracks(t => t.map(r => ({ ...r, file: null })));
    await reload();
    onChanged();
    setNotice(`Gespeichert: ${preview.length} Abschnitte.`);
  });

  const duration = segments.length ? segments[segments.length - 1].end_ms : 0;
  const present = allSpeakers.filter(s => segments.some(x => x.speaker === s));

  return (
    <div className="space-y-6">
      <Notice error={error} notice={notice} />
      <section className={card}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold">Text der Aufnahme hochladen</h2>
          <p className="text-sm text-slate-400" data-testid="segment-count">
            {segments.length ? `${segments.length} Abschnitte · ${fmtTime(duration)} · Sprecher: ${present.join(', ') || 'noch keine'}` : 'Noch kein Text'}
          </p>
        </div>
        <ol className="list-decimal pl-5 text-sm text-slate-400 space-y-0.5">
          <li>Einzelspuren auf dem PC auf <code>Transkribieren.cmd</code> ziehen (Ordner <code>tools/transkription</code>). Daneben entstehen .srt-Dateien.</li>
          <li>Hier pro Sprecher die passende .srt-Datei wählen. Für alte Folgen geht auch die Datei aus Spotify; dann den Namen leer lassen.</li>
        </ol>
        <div className="space-y-2">
          {tracks.map((t, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2">
              <input className={`${input} max-w-[11rem]`} placeholder="Name (leer = unbekannt)" aria-label="Sprecher" value={t.speaker}
                onChange={e => setTracks(l => l.map((x, j) => (j === i ? { ...x, speaker: e.target.value } : x)))} />
              <input type="file" accept=".srt,.vtt,text/plain" data-testid={`track-file-${i}`} aria-label={`Datei für ${t.speaker || 'Spur'}`}
                onChange={e => { const f = e.target.files?.[0] ?? null; setTracks(l => l.map((x, j) => (j === i ? { ...x, file: f } : x))); }}
                className="text-sm text-slate-300 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-700 file:px-3 file:py-1.5 file:text-white" />
              {tracks.length > 1 && (
                <button aria-label="Spur entfernen" onClick={() => setTracks(l => l.filter((_, j) => j !== i))} className="text-slate-500 hover:text-rose-300"><X className="h-4 w-4" /></button>
              )}
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            <button onClick={readTracks} disabled={busy} className={`${btn} bg-cyan-500 text-slate-900 hover:bg-cyan-400`}>
              <Upload className="h-4 w-4" /> Einlesen
            </button>
            <button onClick={() => setTracks(l => [...l, { speaker: 'Gast', file: null }])} className={`${btn} text-slate-300 hover:text-white`}>
              <Plus className="h-4 w-4" /> Weitere Person
            </button>
          </div>
        </div>
        {preview && (
          <div className="rounded-xl border border-cyan-400/40 p-3 space-y-2">
            <p className="text-sm">Vorschau: {preview.length} Abschnitte, {fmtTime(preview[preview.length - 1].end_ms)}.</p>
            <ul className="text-xs text-slate-300 space-y-0.5">
              {preview.slice(0, 6).map((s, i) => <li key={i}>[{fmtTime(s.start_ms)}] {s.speaker ?? '–'}: {s.text}</li>)}
            </ul>
            <div className="flex gap-2">
              <button onClick={save} disabled={busy} className={`${btn} bg-cyan-500 text-slate-900 hover:bg-cyan-400`}><Save className="h-4 w-4" /> Speichern</button>
              <button onClick={() => setPreview(null)} className={`${btn} text-slate-300`}>Verwerfen</button>
            </div>
          </div>
        )}
      </section>

      {segments.length > 0 && (
        <section className={card}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">Text prüfen</h2>
            <div className="flex flex-wrap gap-2">
            <button
              onClick={() => download(`${transcriptFileBase(topic.episode_number, topic.title)}.srt`, '\uFEFF' + toSrt(segments), 'application/x-subrip;charset=utf-8')}
              title="Mit Zeitangaben, z. B. für Untertitel"
              className={`${btn} border border-white/15 text-slate-200 hover:bg-white/5`}>
              <Download className="h-4 w-4" /> SRT herunterladen
            </button>
            <button
              onClick={() => download(`${transcriptFileBase(topic.episode_number, topic.title)}.txt`, '\uFEFF' + transcriptForWebsite(segments).replace(/\n/g, '\r\n'), 'text/plain;charset=utf-8')}
              title="Reiner Text ohne Zeitangaben"
              className={`${btn} border border-white/15 text-slate-200 hover:bg-white/5`}>
              <Download className="h-4 w-4" /> TXT herunterladen
            </button>
            {topic.episode_number !== null && (
              <button disabled={busy}
                onClick={() => window.confirm(`Diesen Text als Transkript von Folge #${topic.episode_number} auf der Webseite zeigen? Ein vorhandenes wird ersetzt.`)
                  && act(async () => { await publishTranscript(topic.episode_number as number, segments); setNotice('Auf der Webseite übernommen.'); })}
                className={`${btn} border border-white/15 text-slate-200 hover:bg-white/5`}>
                <Globe className="h-4 w-4" /> Auf die Webseite übernehmen
              </button>
            )}
            </div>
          </div>
          <p className="text-xs text-slate-400">Stimmt ein Sprecher nicht, links in der Zeile ändern. Wird sofort gespeichert.</p>
          <ul className="max-h-[28rem] overflow-auto divide-y divide-white/5 rounded-xl border border-white/10" data-testid="segment-list">
            {segments.slice(0, shown).map(s => (
              <li key={s.id} className="flex gap-3 px-3 py-1.5 text-sm">
                <span className="text-slate-500 font-mono text-xs pt-1 w-14 shrink-0">{fmtTime(s.start_ms)}</span>
                <select value={s.speaker ?? ''} disabled={busy} aria-label="Sprecher dieser Zeile"
                  onChange={e => act(async () => { const u = await setSegmentSpeaker(s.id, e.target.value || null); setSegments(l => l.map(x => (x.id === u.id ? u : x))); onChanged(); })}
                  className="rounded bg-slate-800 border border-white/10 px-1 text-xs text-white h-6 shrink-0">
                  <option value="">–</option>
                  {allSpeakers.map(n => <option key={n} value={n}>{n}</option>)}
                </select>
                <span className="text-slate-200">{s.text}</span>
              </li>
            ))}
          </ul>
          {shown < segments.length && (
            <button onClick={() => setShown(n => n + PAGE * 3)} className="text-sm text-cyan-300 hover:underline">Weitere anzeigen ({segments.length - shown})</button>
          )}
        </section>
      )}
    </div>
  );
}
