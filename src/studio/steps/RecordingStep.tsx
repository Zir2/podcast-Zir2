import { errorText } from './errorText';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowRight, ClipboardPaste, Database, Download, Globe, Plus, Save, Upload, X } from 'lucide-react';
import type { StudioTopic } from '../types';
import {
  AvailableTranscriptEpisode, fmtTime, listEpisodesWithTranscripts, loadExistingEpisodeTranscript, loadSegments,
  mergeTracks, parseSrt, parseTranscriptText, publishTranscript, replaceSegments, setSegmentSpeaker,
  StoredSegment, toSrt, transcriptFileBase, transcriptForWebsite, type Segment,
} from '../transcript';
import { download } from '../studioService';
import ToastMessages from './ToastMessages';
import { confirmDialog } from '../ui/confirm';
import { Notice, Tabs } from '../ui';
import { buttonClass, iconButtonClass, fieldClass, compactFieldClass, cardClass, sectionTitleClass } from '../ui/styles';

const PAGE = 80;
interface TrackRow { speaker: string; file: File | null }

interface Props {
  topic: StudioTopic;
  speakers: string[];
  archive?: StudioTopic[];
  onChanged: () => void;
  onNextStep?: () => void;
}

/** Schritt 3: Text der Aufnahme hochladen, einfügen oder aus vorhandener Folge laden. */
export default function RecordingStep({ topic, speakers, archive = [], onChanged, onNextStep }: Props) {
  const [segments, setSegments] = useState<StoredSegment[]>([]);
  const [tracks, setTracks] = useState<TrackRow[]>(speakers.slice(0, 2).map(s => ({ speaker: s, file: null })));
  const [preview, setPreview] = useState<Segment[] | null>(null);
  const [pastedText, setPastedText] = useState('');
  const [availableEpisodes, setAvailableEpisodes] = useState<AvailableTranscriptEpisode[]>([]);
  const [selectedExistingEp, setSelectedExistingEp] = useState<string>(
    topic.episode_number !== null ? String(topic.episode_number) : '',
  );
  const [shown, setShown] = useState(PAGE);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const reload = useCallback(async () => setSegments(await loadSegments(topic.id)), [topic.id]);
  useEffect(() => { reload().catch(e => setError(errorText(e))); }, [reload]);

  useEffect(() => {
    let active = true;
    listEpisodesWithTranscripts(archive).then(list => {
      if (!active) return;
      setAvailableEpisodes(list);
      setSelectedExistingEp(prev => {
        if (topic.episode_number !== null && list.some(e => e.episode === topic.episode_number)) {
          return String(topic.episode_number);
        }
        if (prev && list.some(e => String(e.episode) === prev)) return prev;
        return list[0] ? String(list[0].episode) : '';
      });
    });
    return () => { active = false; };
  }, [archive, topic.episode_number]);

  const [source, setSource] = useState<'folge' | 'einfuegen' | 'datei' | null>(null);

  const allSpeakers = useMemo(
    () => [...new Set([...speakers, ...segments.map(s => s.speaker).filter((s): s is string => !!s)])],
    [speakers, segments],
  );

  const pastedPreviewCount = useMemo(
    () => (pastedText.trim() ? parseTranscriptText(pastedText, { speakers: allSpeakers, durationMinutes: topic.duration_minutes }).length : 0),
    [pastedText, allSpeakers, topic.duration_minutes],
  );

  const act = async (fn: () => Promise<void>) => {
    setBusy(true); setError(null); setNotice(null);
    try { await fn(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };

  const confirmReplace = async () =>
    !segments.length || confirmDialog('Der bisher im Studio gespeicherte Text dieser Folge wird ersetzt. Weiter?', 'Ersetzen');

  const readTracks = () => act(async () => {
    const chosen = tracks.filter(t => t.file);
    if (!chosen.length) throw new Error('Bitte mindestens eine Datei auswählen.');
    const parsed = await Promise.all(chosen.map(async t => {
      const raw = await t.file!.text();
      const sp = t.speaker.trim() || null;
      const srt = parseSrt(raw, sp);
      if (srt.length > 0) return srt;
      // Fallback: auch reine .txt-Transkriptdateien akzeptieren
      const plain = parseTranscriptText(raw, { speakers: allSpeakers, durationMinutes: topic.duration_minutes });
      return sp ? plain.map(s => ({ ...s, speaker: s.speaker ?? sp })) : plain;
    }));
    const empty = chosen.filter((_, i) => parsed[i].length === 0).map(t => t.file!.name);
    if (empty.length) throw new Error(`In ${empty.join(', ')} wurde kein lesbarer Text gefunden.`);
    setPreview(mergeTracks(parsed));
  });

  const save = () => act(async () => {
    if (!preview) return;
    if (!(await confirmReplace())) return;
    await replaceSegments(topic.id, preview, preview.some(s => s.speaker) ? 'einzelspur' : 'srt');
    setPreview(null);
    setTracks(t => t.map(r => ({ ...r, file: null })));
    await reload();
    onChanged();
    setNotice(`Gespeichert: ${preview.length} Abschnitte. Du kannst jetzt mit „4. Veröffentlichen“ weitermachen.`);
  });

  const savePasted = () => act(async () => {
    const parsed = parseTranscriptText(pastedText, { speakers: allSpeakers, durationMinutes: topic.duration_minutes });
    if (parsed.length === 0) throw new Error('Bitte zuerst einen Transkript-Text einfügen.');
    if (!(await confirmReplace())) return;
    const isSrt = parseSrt(pastedText).length > 0;
    await replaceSegments(topic.id, parsed, isSrt ? 'srt' : 'hand');
    setPastedText('');
    await reload();
    onChanged();
    setNotice(`Eingefügtes Transkript gespeichert (${parsed.length} Abschnitte). Du kannst direkt mit Shownotes, Clips und Social Media weitermachen.`);
  });

  const loadFromExisting = () => act(async () => {
    const epNum = Number(selectedExistingEp);
    if (!Number.isFinite(epNum) || epNum <= 0) throw new Error('Bitte eine vorhandene Folge auswählen.');
    const loaded = await loadExistingEpisodeTranscript(epNum);
    if (!loaded) throw new Error(`Für Folge #${epNum} wurde kein vorhandenes Transkript gefunden.`);
    if (!(await confirmReplace())) return;
    const duration = (epNum === topic.episode_number ? topic.duration_minutes : null) ?? loaded.durationMinutes ?? topic.duration_minutes;
    const parsed = parseTranscriptText(loaded.text, { speakers: allSpeakers, durationMinutes: duration });
    if (parsed.length === 0) throw new Error(`Das Transkript von Folge #${epNum} ist leer.`);
    await replaceSegments(topic.id, parsed, 'hand');
    await reload();
    onChanged();
    setNotice(`Transkript von Folge #${epNum} geladen (${parsed.length} Abschnitte). Du kannst jetzt direkt mit „4. Veröffentlichen“ weitermachen.`);
  });

  // Ohne eigene Wahl: die vorhandene Folge, wenn es eine gibt, sonst Einfügen
  const activeSource = source ?? (availableEpisodes.length > 0 ? 'folge' : 'einfuegen');
  const duration = segments.length ? segments[segments.length - 1].end_ms : 0;
  const present = allSpeakers.filter(s => segments.some(x => x.speaker === s));

  return (
    <div className="space-y-6">
      <ToastMessages error={error} notice={notice} />

      {segments.length > 0 && onNextStep && (
        <Notice kind="success"><div className="flex flex-wrap items-center justify-between gap-3">
          <span>Transkript ist bereit ({segments.length} Abschnitte · {fmtTime(duration)}).</span>
          <button onClick={onNextStep} className={buttonClass('primary')}>
            Weiter zu 4. Veröffentlichen <ArrowRight className="h-4 w-4" />
          </button>
        </div></Notice>
      )}

      <Tabs label="Woher kommt der Text?" active={activeSource} onChange={setSource}
        items={[
          ...(availableEpisodes.length > 0 ? [{ key: 'folge' as const, label: 'Vorhandene Folge' }] : []),
          { key: 'einfuegen' as const, label: 'Einfügen' },
          { key: 'datei' as const, label: 'Datei hochladen' },
        ]} />

      {availableEpisodes.length > 0 && (
        <section className={cardClass} hidden={activeSource !== 'folge'}>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className={sectionTitleClass}>Transkript aus vorhandener Folge laden</h2>
            {topic.episode_number !== null && availableEpisodes.some(e => e.episode === topic.episode_number) && (
              <span className="text-xs text-studio-accent">Passendes Transkript zu Folge #{topic.episode_number} verfügbar</span>
            )}
          </div>
          <p className="text-sm text-studio-muted">
            Für bereits erschienene Folgen liegt das Transkript schon vor — mit einem Klick ins Studio holen, um Shownotes, Clips und Social Media nachzubereiten.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Vorhandene Folge mit Transkript auswählen"
              value={selectedExistingEp}
              onChange={e => setSelectedExistingEp(e.target.value)}
              className={`${fieldClass} max-w-xl`}
            >
              {availableEpisodes.map(ep => (
                <option key={ep.episode} value={String(ep.episode)}>
                  Folge #{ep.episode}: {ep.title}
                </option>
              ))}
            </select>
            <button
              onClick={loadFromExisting}
              disabled={busy || !selectedExistingEp}
              data-testid="load-existing-transcript"
              className={buttonClass('primary')}
            >
              <Database className="h-4 w-4" /> Transkript laden & übernehmen
            </button>
          </div>
        </section>
      )}

      <section className={cardClass} hidden={activeSource !== 'einfuegen'}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className={sectionTitleClass}>Transkript direkt einfügen</h2>
          {pastedPreviewCount > 0 && (
            <span className="text-xs text-studio-accent">{pastedPreviewCount} Abschnitte erkannt</span>
          )}
        </div>
        <p className="text-sm text-studio-muted">
          Egal ob normaler Fließtext, Text mit <code>Patrick:</code> / <code>Tobias:</code>, Zeilen mit Zeitmarken (<code>[12:34]</code>) oder kompletter SRT-Inhalt: einfach hier reinkopieren und übernehmen.
        </p>
        <textarea
          rows={7}
          value={pastedText}
          onChange={e => setPastedText(e.target.value)}
          aria-label="Transkript-Text einfügen"
          data-testid="paste-transcript-input"
          placeholder={'Transkript hier einfügen ...\n(Fließtext, „Patrick: ...“, „[00:15] Text“ oder SRT mit Zeitcodes)'}
          className={`${fieldClass} font-mono text-sm`}
        />
        <div className="flex flex-wrap gap-2">
          <button
            onClick={savePasted}
            disabled={busy || !pastedText.trim()}
            data-testid="save-pasted-transcript"
            className={buttonClass('primary')}
          >
            <ClipboardPaste className="h-4 w-4" /> Eingefügtes Transkript übernehmen
          </button>
          {pastedText && (
            <button onClick={() => setPastedText('')} disabled={busy} className={buttonClass('quiet')}>
              Leeren
            </button>
          )}
        </div>
      </section>

      <section className={cardClass} hidden={activeSource !== 'datei'}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className={sectionTitleClass}>Einzelspuren oder Datei hochladen</h2>
          <p className="text-sm text-studio-muted" data-testid="segment-count">
            {segments.length ? `${segments.length} Abschnitte · ${fmtTime(duration)} · Sprecher: ${present.join(', ') || 'noch keine'}` : 'Noch kein Text'}
          </p>
        </div>
        <ol className="list-decimal pl-5 text-sm text-studio-muted space-y-0.5">
          <li>Einzelspuren auf dem PC auf <code>Transkribieren.cmd</code> ziehen (Ordner <code>tools/transkription</code>). Daneben entstehen .srt-Dateien.</li>
          <li>Hier pro Sprecher die passende .srt- oder .txt-Datei wählen. Für eine Gesamtdatei ohne Sprecher den Namen leer lassen.</li>
        </ol>
        <div className="space-y-2">
          {tracks.map((t, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2">
              <input className={`${fieldClass} max-w-[11rem]`} placeholder="Name (leer = unbekannt)" aria-label="Sprecher" value={t.speaker}
                onChange={e => setTracks(l => l.map((x, j) => (j === i ? { ...x, speaker: e.target.value } : x)))} />
              <input type="file" accept=".srt,.vtt,.txt,text/plain" data-testid={`track-file-${i}`} aria-label={`Datei für ${t.speaker || 'Spur'}`}
                onChange={e => { const f = e.target.files?.[0] ?? null; setTracks(l => l.map((x, j) => (j === i ? { ...x, file: f } : x))); }}
                className="text-sm text-studio-ink file:mr-3 file:rounded-control file:border-0 file:bg-studio-field file:px-3 file:py-1.5 file:text-studio-ink" />
              {tracks.length > 1 && (
                <button aria-label="Spur entfernen" onClick={() => setTracks(l => l.filter((_, j) => j !== i))} className={iconButtonClass(true)}><X className="h-4 w-4" /></button>
              )}
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            <button onClick={readTracks} disabled={busy} className={buttonClass('primary')}>
              <Upload className="h-4 w-4" /> Einlesen
            </button>
            <button onClick={() => setTracks(l => [...l, { speaker: 'Gast', file: null }])} className={buttonClass('quiet')}>
              <Plus className="h-4 w-4" /> Weitere Person
            </button>
          </div>
        </div>
        {preview && (
          <div className="rounded-surface border border-studio-accent/40 p-3 space-y-2">
            <p className="text-sm">Vorschau: {preview.length} Abschnitte, {fmtTime(preview[preview.length - 1].end_ms)}.</p>
            <ul className="text-xs text-studio-ink space-y-0.5">
              {preview.slice(0, 6).map((s, i) => <li key={i}>[{fmtTime(s.start_ms)}] {s.speaker ?? '–'}: {s.text}</li>)}
            </ul>
            <div className="flex gap-2">
              <button onClick={save} disabled={busy} className={buttonClass('primary')}><Save className="h-4 w-4" /> Übernehmen</button>
              <button onClick={() => setPreview(null)} className={buttonClass('quiet')}>Verwerfen</button>
            </div>
          </div>
        )}
      </section>

      {segments.length > 0 && (
        <section className={cardClass}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className={sectionTitleClass}>Text prüfen</h2>
            <div className="flex flex-wrap gap-2">
            <button
              onClick={() => download(`${transcriptFileBase(topic.episode_number, topic.title)}.srt`, '\uFEFF' + toSrt(segments), 'application/x-subrip;charset=utf-8')}
              title="Mit Zeitangaben, z. B. für Untertitel"
              className={buttonClass('secondary')}>
              <Download className="h-4 w-4" /> SRT herunterladen
            </button>
            <button
              onClick={() => download(`${transcriptFileBase(topic.episode_number, topic.title)}.txt`, '\uFEFF' + transcriptForWebsite(segments).replace(/\n/g, '\r\n'), 'text/plain;charset=utf-8')}
              title="Reiner Text ohne Zeitangaben"
              className={buttonClass('secondary')}>
              <Download className="h-4 w-4" /> TXT herunterladen
            </button>
            {topic.episode_number !== null && (
              <button disabled={busy}
                onClick={async () => (await confirmDialog(`Diesen Text als Transkript von Folge #${topic.episode_number} auf der Webseite zeigen? Ein vorhandenes wird ersetzt.`, 'Übernehmen'))
                  && act(async () => { await publishTranscript(topic.episode_number as number, segments); setNotice('Auf der Webseite übernommen.'); })}
                className={buttonClass('secondary')}>
                <Globe className="h-4 w-4" /> Auf die Webseite übernehmen
              </button>
            )}
            </div>
          </div>
          <p className="text-xs text-studio-muted">Stimmt ein Sprecher nicht, links in der Zeile ändern. Wird sofort gespeichert.</p>
          <ul className="max-h-[28rem] overflow-auto divide-y divide-studio-line rounded-surface border border-studio-line" data-testid="segment-list">
            {segments.slice(0, shown).map(s => (
              <li key={s.id} className="flex gap-3 px-3 py-1.5 text-sm">
                <span className="text-studio-muted font-mono text-xs pt-1 w-14 shrink-0">{fmtTime(s.start_ms)}</span>
                <select value={s.speaker ?? ''} disabled={busy} aria-label="Sprecher dieser Zeile"
                  onChange={e => act(async () => { const u = await setSegmentSpeaker(s.id, e.target.value || null); setSegments(l => l.map(x => (x.id === u.id ? u : x))); onChanged(); })}
                  className={`${compactFieldClass} shrink-0`}>
                  <option value="">–</option>
                  {allSpeakers.map(n => <option key={n} value={n}>{n}</option>)}
                </select>
                <span className="text-studio-ink">{s.text}</span>
              </li>
            ))}
          </ul>
          {shown < segments.length && (
            <button onClick={() => setShown(n => n + PAGE * 3)} className="text-sm text-studio-accent hover:underline">Weitere anzeigen ({segments.length - shown})</button>
          )}
        </section>
      )}
    </div>
  );
}
