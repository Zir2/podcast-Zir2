import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Check, Copy, Globe, Loader2, Plus, Save, Trash2, Upload, X } from 'lucide-react';
import AdminNav from '../components/AdminNav';
import { loadStudio } from './studioService';
import type { StudioTopic } from './types';
import { AiSettings, loadPackage, loadRuns, loadSettings, monthCostUsd, StudioPackage, StudioRun } from './ai';
import {
  fmtTime, loadSegments, mergeTracks, parseSrt, publishTranscript, replaceSegments, setSegmentSpeaker,
  StoredSegment, type Segment,
} from './transcript';
import {
  applyClipsRun, applyShownotesRun, ClipStatus, createClipsRun, createShownotesRun, deleteClip, loadClips,
  PackageExtra, savePackageFields, setClipStatus, StudioClip,
} from './post';
import RunControls from './RunControls';

const input = 'w-full rounded-lg bg-slate-800/80 border border-white/10 px-3 py-2 text-white text-sm focus:outline-none focus:border-cyan-400';
const btn = 'inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium disabled:opacity-50';
const label = 'block text-xs uppercase tracking-wide text-slate-400 mb-1';
const card = 'rounded-2xl border border-white/10 bg-slate-900/70 p-5 space-y-4';
const PAGE = 80;

interface TrackRow { speaker: string; file: File | null }

function errorText(e: unknown) {
  return e && typeof e === 'object' && 'message' in e ? String((e as { message: string }).message) : 'Unbekannter Fehler';
}

const CLIP_BADGE: Record<ClipStatus, string> = {
  vorschlag: 'border-slate-500/40 text-slate-300',
  freigegeben: 'border-emerald-500/40 text-emerald-300',
  verworfen: 'border-rose-500/40 text-rose-300 opacity-60',
};

export default function PostProductionPage() {
  const { topicId = '' } = useParams();
  const [topic, setTopic] = useState<StudioTopic | null>(null);
  const [speakers, setSpeakers] = useState<string[]>(['Patrick', 'Tobias']);
  const [segments, setSegments] = useState<StoredSegment[]>([]);
  const [pkg, setPkg] = useState<(StudioPackage & Partial<PackageExtra>) | null>(null);
  const [clips, setClips] = useState<StudioClip[]>([]);
  const [runs, setRuns] = useState<StudioRun[]>([]);
  const [settings, setSettings] = useState<AiSettings | null>(null);
  const [spent, setSpent] = useState(0);
  const [tracks, setTracks] = useState<TrackRow[]>([{ speaker: 'Patrick', file: null }, { speaker: 'Tobias', file: null }]);
  const [preview, setPreview] = useState<Segment[] | null>(null);
  const [shown, setShown] = useState(PAGE);
  const [fields, setFields] = useState({ description: '', chapters: '', tags: '', cut_plan: '' });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const applyPkg = (p: (StudioPackage & Partial<PackageExtra>) | null) => {
    setPkg(p);
    setFields({ description: p?.description ?? '', chapters: p?.chapters ?? '', tags: p?.tags ?? '', cut_plan: p?.cut_plan ?? '' });
  };

  const reload = useCallback(async () => {
    const [s, p, c, r] = await Promise.all([loadSegments(topicId), loadPackage(topicId), loadClips(topicId), loadRuns(topicId)]);
    setSegments(s);
    applyPkg(p as StudioPackage & Partial<PackageExtra>);
    setClips(c);
    setRuns(r);
  }, [topicId]);

  useEffect(() => {
    (async () => {
      try {
        const studio = await loadStudio();
        setTopic(studio.topics.find(t => t.id === topicId) ?? null);
        if (studio.members.length) setSpeakers(studio.members.map(m => m.name));
        const [s, c] = await Promise.all([loadSettings(), monthCostUsd()]);
        setSettings(s);
        setSpent(c);
        await reload();
      } catch (e) {
        setError(errorText(e));
      } finally {
        setLoading(false);
      }
    })();
  }, [topicId, reload]);

  const allSpeakers = useMemo(
    () => [...new Set([...speakers, ...segments.map(s => s.speaker).filter((s): s is string => !!s)])],
    [speakers, segments],
  );
  const openLocal = (kind: string) => runs.find(r => r.kind === kind && r.mode === 'lokal' && r.status === 'offen') ?? null;
  const duration = segments.length ? segments[segments.length - 1].end_ms : 0;

  const act = async (fn: () => Promise<void>) => {
    setBusy(true); setError(null); setNotice(null);
    try { await fn(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };

  const readTracks = () => act(async () => {
    const chosen = tracks.filter(t => t.file);
    if (!chosen.length) throw new Error('Bitte mindestens eine SRT-Datei auswählen.');
    const parsed = await Promise.all(chosen.map(async t => parseSrt(await t.file!.text(), t.speaker.trim() || null)));
    const empty = chosen.filter((_, i) => parsed[i].length === 0).map(t => t.file!.name);
    if (empty.length) throw new Error(`Keine Zeitmarken gefunden in: ${empty.join(', ')}. Ist das eine SRT- oder VTT-Datei?`);
    setPreview(mergeTracks(parsed));
  });

  const saveTranscript = () => act(async () => {
    if (!preview) return;
    if (segments.length && !window.confirm('Das gespeicherte Transkript dieses Themas wird ersetzt. Fortfahren?')) return;
    const withSpeaker = preview.some(s => s.speaker);
    await replaceSegments(topicId, preview, withSpeaker ? 'einzelspur' : 'srt');
    setPreview(null);
    setTracks(t => t.map(r => ({ ...r, file: null })));
    await reload();
    setNotice(`Transkript gespeichert: ${preview.length} Abschnitte.`);
  });

  const copy = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(c => (c === key ? null : c)), 2000);
  };

  const refreshSpent = async () => setSpent(await monthCostUsd());

  if (loading) {
    return <div className="min-h-screen bg-page-bg flex items-center justify-center"><Loader2 className="h-10 w-10 animate-spin text-cyan-400" /></div>;
  }

  const dirty = fields.description !== (pkg?.description ?? '') || fields.chapters !== (pkg?.chapters ?? '') ||
    fields.tags !== (pkg?.tags ?? '') || fields.cut_plan !== (pkg?.cut_plan ?? '');

  return (
    <div className="min-h-screen bg-page-bg text-white">
      <AdminNav />
      <main className="mx-auto max-w-6xl px-4 md:px-8 py-8 space-y-6">
        <Link to="/admin/studio" className="inline-flex items-center gap-2 text-sm text-slate-400 hover:text-white">
          <ArrowLeft className="h-4 w-4" /> Redaktionsplan
        </Link>
        {!topic ? <p className="text-rose-200">{error ?? 'Thema nicht gefunden.'}</p> : (<>
          <div>
            <p className="text-sm text-slate-400">Nach der Aufnahme</p>
            <h1 className="text-2xl md:text-3xl font-bold">
              {topic.episode_number !== null && <span className="text-slate-500 mr-2">#{topic.episode_number}</span>}{topic.title}
            </h1>
          </div>
          {error && <p className="rounded-lg bg-rose-500/15 border border-rose-500/40 px-3 py-2 text-rose-200 text-sm">{error}</p>}
          {notice && <p className="rounded-lg bg-emerald-500/10 border border-emerald-500/40 px-3 py-2 text-emerald-200 text-sm">{notice}</p>}

          {/* 1. Transkript */}
          <section className={card}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-lg font-semibold">1. Transkript</h2>
              <p className="text-sm text-slate-400" data-testid="segment-count">
                {segments.length ? `${segments.length} Abschnitte · ${fmtTime(duration)} · Sprecher: ${allSpeakers.filter(s => segments.some(x => x.speaker === s)).join(', ') || 'keine'}` : 'Noch kein Transkript'}
              </p>
            </div>
            <p className="text-sm text-slate-400">
              Pro Sprecher die SRT-Datei der Einzelspur hochladen (lokal erzeugt mit <code>tools/transkription</code>).
              Für alte Folgen geht auch die SRT aus Spotify: dann den Sprecher leer lassen und unten von Hand zuordnen.
            </p>
            <div className="space-y-2">
              {tracks.map((t, i) => (
                <div key={i} className="flex flex-wrap items-center gap-2">
                  <input className={`${input} max-w-[12rem]`} placeholder="Sprecher (leer = ohne)" value={t.speaker}
                    onChange={e => setTracks(l => l.map((x, j) => (j === i ? { ...x, speaker: e.target.value } : x)))} />
                  <input type="file" accept=".srt,.vtt,text/plain" data-testid={`track-file-${i}`}
                    onChange={e => { const f = e.target.files?.[0] ?? null; setTracks(l => l.map((x, j) => (j === i ? { ...x, file: f } : x))); }}
                    className="text-sm text-slate-300 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-700 file:px-3 file:py-1.5 file:text-white" />
                  {tracks.length > 1 && (
                    <button aria-label="Spur entfernen" onClick={() => setTracks(l => l.filter((_, j) => j !== i))} className="text-slate-500 hover:text-rose-300"><X className="h-4 w-4" /></button>
                  )}
                </div>
              ))}
              <div className="flex flex-wrap gap-2">
                <button onClick={() => setTracks(l => [...l, { speaker: 'Gast', file: null }])} className={`${btn} border border-white/15 text-slate-200 hover:bg-white/5`}>
                  <Plus className="h-4 w-4" /> Weitere Spur
                </button>
                <button onClick={readTracks} disabled={busy} className={`${btn} border border-cyan-400/50 text-cyan-200 hover:bg-cyan-400/10`}>
                  <Upload className="h-4 w-4" /> Einlesen und Vorschau
                </button>
              </div>
            </div>
            {preview && (
              <div className="rounded-xl border border-cyan-400/40 p-3 space-y-2">
                <p className="text-sm">Vorschau: {preview.length} Abschnitte, {fmtTime(preview[preview.length - 1].end_ms)}. Erste Zeilen:</p>
                <ul className="text-xs text-slate-300 space-y-0.5">
                  {preview.slice(0, 6).map((s, i) => <li key={i}>[{fmtTime(s.start_ms)}] {s.speaker ?? '–'}: {s.text}</li>)}
                </ul>
                <div className="flex gap-2">
                  <button onClick={saveTranscript} disabled={busy} className={`${btn} bg-cyan-500 text-slate-900 hover:bg-cyan-400`}><Save className="h-4 w-4" /> Zusammenführen und speichern</button>
                  <button onClick={() => setPreview(null)} className={`${btn} text-slate-300`}>Verwerfen</button>
                </div>
              </div>
            )}
            {segments.length > 0 && (
              <>
                <ul className="max-h-[28rem] overflow-auto divide-y divide-white/5 rounded-xl border border-white/10" data-testid="segment-list">
                  {segments.slice(0, shown).map(s => (
                    <li key={s.id} className="flex gap-3 px-3 py-1.5 text-sm">
                      <span className="text-slate-500 font-mono text-xs pt-1 w-14 shrink-0">{fmtTime(s.start_ms)}</span>
                      <select value={s.speaker ?? ''} disabled={busy}
                        onChange={e => act(async () => {
                          const u = await setSegmentSpeaker(s.id, e.target.value || null);
                          setSegments(l => l.map(x => (x.id === u.id ? u : x)));
                        })}
                        className="rounded bg-slate-800 border border-white/10 px-1 text-xs text-white h-6 shrink-0">
                        <option value="">–</option>
                        {allSpeakers.map(n => <option key={n} value={n}>{n}</option>)}
                      </select>
                      <span className="text-slate-200">{s.text}</span>
                    </li>
                  ))}
                </ul>
                <div className="flex flex-wrap items-center gap-3">
                  {shown < segments.length && (
                    <button onClick={() => setShown(n => n + PAGE * 3)} className="text-sm text-cyan-300 hover:underline">Weitere anzeigen ({segments.length - shown})</button>
                  )}
                  {topic.episode_number !== null && (
                    <button disabled={busy}
                      onClick={() => window.confirm(`Transkript als Webseiten-Transkript von Folge #${topic.episode_number} übernehmen? Ein vorhandenes wird ersetzt und ist öffentlich sichtbar.`)
                        && act(async () => { await publishTranscript(topic.episode_number as number, segments); setNotice('Transkript auf der Webseite übernommen.'); })}
                      className={`${btn} border border-white/15 text-slate-200 hover:bg-white/5`}>
                      <Globe className="h-4 w-4" /> Auf die Webseite übernehmen
                    </button>
                  )}
                </div>
              </>
            )}
          </section>

          {/* 2. Shownotes */}
          <section className={card}>
            <h2 className="text-lg font-semibold">2. Shownotes und Kapitel</h2>
            <RunControls label="Shownotes erstellen" settings={settings} spent={spent} disabled={!segments.length}
              openLocalRun={openLocal('shownotes')} onError={setError} onSpentChanged={refreshSpent}
              create={mode => createShownotesRun(topic, segments, mode)}
              apply={async done => { applyPkg(await applyShownotesRun(topicId, done)); setRuns(await loadRuns(topicId)); setNotice('Shownotes übernommen. Bitte gegenlesen.'); }} />
            {!!pkg?.title_options?.length && (
              <div>
                <p className={label}>Titelvorschläge (anklicken zum Kopieren)</p>
                <ul className="space-y-1">
                  {pkg.title_options.map((t, i) => (
                    <li key={i}>
                      <button onClick={() => copy(`t${i}`, t)} className="inline-flex items-center gap-2 text-sm text-slate-200 hover:text-cyan-300">
                        {copied === `t${i}` ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                        {t} <span className="text-xs text-slate-500">{t.length} Zeichen</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <label className={label} htmlFor="p-desc">Beschreibung ({fields.description.trim() ? fields.description.trim().split(/\s+/).length : 0} Wörter, Ziel 120–180)</label>
                <textarea id="p-desc" rows={9} className={input} value={fields.description} onChange={e => setFields(f => ({ ...f, description: e.target.value }))} />
              </div>
              <div>
                <label className={label} htmlFor="p-chap">Kapitel (eine Zeile pro Kapitel: 00:00 Titel)</label>
                <textarea id="p-chap" rows={9} className={`${input} font-mono`} value={fields.chapters} onChange={e => setFields(f => ({ ...f, chapters: e.target.value }))} />
              </div>
            </div>
            <div>
              <label className={label} htmlFor="p-tags">Tags (mit Komma getrennt)</label>
              <input id="p-tags" className={input} value={fields.tags} onChange={e => setFields(f => ({ ...f, tags: e.target.value }))} />
            </div>
            <button disabled={busy || !dirty}
              onClick={() => act(async () => { applyPkg(await savePackageFields(topicId, fields)); setNotice('Gespeichert.'); })}
              className={`${btn} border border-white/15 text-slate-200 hover:bg-white/5`}><Save className="h-4 w-4" /> Speichern</button>
          </section>

          {/* 3. Clips */}
          <section className={card}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-lg font-semibold">3. Clips und Schnittplan</h2>
              <p className="text-sm text-slate-400">{clips.filter(c => c.status === 'freigegeben').length} von {clips.length} freigegeben</p>
            </div>
            <RunControls label="Clips vorschlagen" settings={settings} spent={spent} disabled={!segments.length}
              openLocalRun={openLocal('clips')} onError={setError} onSpentChanged={refreshSpent}
              create={mode => createClipsRun(topic, segments, mode)}
              apply={async done => {
                const p = await applyClipsRun(topicId, done, segments);
                await reload();
                setNotice(`${p.clips.length} Clip-Vorschläge übernommen${p.clips.some(c => !c.quote_verified) ? ', bei einigen steht das Zitat nicht wörtlich im Transkript' : ''}.`);
              }} />
            <ul className="space-y-2" data-testid="clip-list">
              {clips.map(c => (
                <li key={c.id} className={`rounded-xl border p-3 ${CLIP_BADGE[c.status]}`}>
                  <div className="flex flex-wrap items-start gap-3">
                    <div className="flex-1 min-w-[16rem]">
                      <p className="font-medium text-white">{c.headline ?? '(ohne Überschrift)'}</p>
                      <p className="text-xs text-slate-400">
                        {c.kind && `${c.kind} · `}
                        {c.start_ms !== null ? fmtTime(c.start_ms) : '?'}–{c.end_ms !== null ? fmtTime(c.end_ms) : '?'}
                        {c.start_ms !== null && c.end_ms !== null && ` (${Math.round((c.end_ms - c.start_ms) / 1000)} s)`}
                      </p>
                    </div>
                    <div className="flex gap-1">
                      {(['freigegeben', 'verworfen', 'vorschlag'] as ClipStatus[]).filter(s => s !== c.status).map(s => (
                        <button key={s} disabled={busy}
                          onClick={() => act(async () => { const u = await setClipStatus(c.id, s); setClips(l => l.map(x => (x.id === u.id ? u : x))); })}
                          className="rounded-lg border border-white/15 px-2 py-1 text-xs text-slate-200 hover:bg-white/5">
                          {s === 'freigegeben' ? 'Freigeben' : s === 'verworfen' ? 'Verwerfen' : 'Zurück auf Vorschlag'}
                        </button>
                      ))}
                      <button aria-label="Clip löschen" disabled={busy}
                        onClick={() => window.confirm('Clip löschen?') && act(async () => { await deleteClip(c.id); setClips(l => l.filter(x => x.id !== c.id)); })}
                        className="text-slate-500 hover:text-rose-300 px-1"><Trash2 className="h-4 w-4" /></button>
                    </div>
                  </div>
                  {c.hook && <p className="mt-2 text-sm"><span className="text-slate-400">Aufhänger: </span>{c.hook}</p>}
                  {c.quote && (
                    <p className="mt-1 text-sm">
                      <span className="text-slate-400">Zitat: </span>„{c.quote}“
                      <span className={`ml-2 text-xs ${c.quote_verified ? 'text-emerald-300' : 'text-amber-200'}`}>
                        {c.quote_verified ? 'wörtlich im Transkript' : 'nicht wörtlich gefunden, prüfen'}
                      </span>
                    </p>
                  )}
                  {c.outro && <p className="mt-1 text-sm"><span className="text-slate-400">Schluss: </span>{c.outro}</p>}
                  {c.reason && <p className="mt-1 text-xs text-slate-400">{c.reason}</p>}
                </li>
              ))}
            </ul>
            <div>
              <label className={label} htmlFor="p-cut">Schnittplan fürs lange Video</label>
              <textarea id="p-cut" rows={8} className={`${input} font-mono`} value={fields.cut_plan} onChange={e => setFields(f => ({ ...f, cut_plan: e.target.value }))} />
            </div>
            <button disabled={busy || !dirty}
              onClick={() => act(async () => { applyPkg(await savePackageFields(topicId, fields)); setNotice('Gespeichert.'); })}
              className={`${btn} border border-white/15 text-slate-200 hover:bg-white/5`}><Save className="h-4 w-4" /> Speichern</button>
          </section>
        </>)}
      </main>
    </div>
  );
}
