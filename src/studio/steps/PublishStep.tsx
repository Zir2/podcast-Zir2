import { errorText } from './errorText';
import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, Trash2 } from 'lucide-react';
import type { StudioTopic } from '../types';
import { AiSettings, loadPackage, loadRuns, StudioPackage, StudioRun } from '../ai';
import { fmtTime, loadSegments, StoredSegment } from '../transcript';
import {
  applyNachbereitungRun, ClipStatus, createNachbereitungRun, deleteClip, loadClips,
  PackageExtra, savePackageFields, setClipStatus, StudioClip, toHashtags,
} from '../post';
import RunControls from '../RunControls';
import { SaveStatus } from '../AutoSave';
import { useAutoSave } from '../useAutoSave';
import ToastMessages from './ToastMessages';
import { confirmDialog } from '../ui/confirm';
import { buttonClass, iconButtonClass, linkClass, fieldClass, labelClass, cardClass, sectionTitleClass } from '../ui/styles';
import { Notice } from '../ui';

type Pkg = (StudioPackage & Partial<PackageExtra>) | null;

const CLIP_STYLE: Record<ClipStatus, string> = {
  vorschlag: 'border-studio-line',
  freigegeben: 'border-studio-ok/40 bg-studio-ok/10',
  verworfen: 'border-studio-line opacity-50',
};

interface Props {
  topic: StudioTopic;
  settings: AiSettings | null;
  onChanged: () => void;
  /** Fehlende oder widerrufene Gast-Einwilligung: sperrt Clips */
  consentReason?: string | null;
}

/** Schritt 4: Shownotes, Kapitel, Clips und Schnittplan aus dem Text der Aufnahme. */
export default function PublishStep({ topic, settings, onChanged, consentReason }: Props) {
  const [segments, setSegments] = useState<StoredSegment[]>([]);
  const [pkg, setPkg] = useState<Pkg>(null);
  const [clips, setClips] = useState<StudioClip[]>([]);
  const [runs, setRuns] = useState<StudioRun[]>([]);
  const [fields, setFields] = useState({ description: '', chapters: '', tags: '', cut_plan: '' });
  const [hashCopied, setHashCopied] = useState(false);
  const hashtags = toHashtags(fields.tags);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copied, setCopied] = useState<number | null>(null);

  const applyPkg = (p: Pkg) => {
    setPkg(p);
    setFields({ description: p?.description ?? '', chapters: p?.chapters ?? '', tags: p?.tags ?? '', cut_plan: p?.cut_plan ?? '' });
  };
  const reload = useCallback(async () => {
    const [s, p, c, r] = await Promise.all([loadSegments(topic.id), loadPackage(topic.id), loadClips(topic.id), loadRuns(topic.id)]);
    setSegments(s); applyPkg(p as Pkg); setClips(c); setRuns(r);
  }, [topic.id]);
  useEffect(() => { reload().catch(e => setError(errorText(e))); }, [reload]);

  const act = async (fn: () => Promise<void>) => {
    setBusy(true); setError(null); setNotice(null);
    try { await fn(); onChanged(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  // offener Kopieren-und-Einfügen-Auftrag (auch ältere getrennte Shownotes-Aufträge)
  const openLocal = runs.find(r => (r.kind === 'nachbereitung' || r.kind === 'shownotes') && r.mode === 'lokal' && r.status === 'offen') ?? null;
  const noText = segments.length === 0;
  const words = fields.description.trim() ? fields.description.trim().split(/\s+/).length : 0;
  const savedFields = { description: pkg?.description ?? '', chapters: pkg?.chapters ?? '', tags: pkg?.tags ?? '', cut_plan: pkg?.cut_plan ?? '' };
  // Handänderungen landen automatisch in der Datenbank; die Felder selbst bleiben unangetastet (kein Tipp geht verloren)
  const auto = useAutoSave(fields, savedFields, async v => { setPkg(await savePackageFields(topic.id, v) as Pkg); onChanged(); });
  const autoSave = <SaveStatus state={auto.state} error={auto.error} />;

  return (
    <div className="space-y-6">
      {consentReason && (
        <Notice kind="error">
          Gesperrt: {consentReason} Im Schritt „Thema“ die Einwilligung eintragen.
        </Notice>
      )}
      <ToastMessages error={error} notice={notice} />
      {noText && <Notice kind="warning">Erst im Schritt „Aufnahme“ den Text hochladen. Shownotes und Clips entstehen daraus.</Notice>}

      <section className={cardClass} data-testid="nachbereitung">
        <h2 className={sectionTitleClass}>Alles mit einem KI-Auftrag erstellen</h2>
        <p className="text-sm text-studio-muted">
          Ein Auftrag, das Transkript geht nur einmal raus: Titel, Beschreibung, Kapitel, Suchbegriffe (daraus die Hashtags),
          Clips mit wörtlichem Zitat, Video-Prompts für die Clips und Schnittplan.
          {consentReason && ' Wegen der fehlenden Einwilligung entstehen nur die Shownotes.'}
        </p>
        <RunControls label={consentReason ? 'Shownotes mit KI erstellen' : 'Shownotes, Clips & Video-Prompts erstellen'}
          settings={settings} disabled={noText} onError={setError}
          openLocalRun={openLocal}
          create={mode => createNachbereitungRun(topic, segments, mode, !consentReason)}
          apply={async done => {
            const r = await applyNachbereitungRun(topic.id, done, segments);
            await reload(); onChanged();
            setNotice(done.kind === 'nachbereitung'
              ? `Shownotes und ${r.clips} Clips mit Video-Prompts übernommen${r.unverified ? `. Bei ${r.unverified} Clip(s) steht das Zitat nicht wörtlich im Text, bitte prüfen` : ''}. Bitte gegenlesen.`
              : 'Shownotes übernommen. Bitte gegenlesen.');
          }} />
      </section>

      <section className={cardClass}>
        <h2 className={sectionTitleClass}>Shownotes und Kapitel</h2>
        {!!pkg?.title_options?.length && (
          <div>
            <p className={labelClass}>Titelvorschläge (anklicken zum Kopieren)</p>
            <ul className="space-y-1">
              {pkg.title_options.map((t, i) => (
                <li key={i}>
                  <button onClick={async () => { await navigator.clipboard.writeText(t); setCopied(i); setTimeout(() => setCopied(null), 2000); }}
                    className={buttonClass('quiet', 'self-start', 'sm')}>
                    {copied === i ? <Check className="h-3 w-3 text-studio-ok" /> : <Copy className="h-3 w-3" />}
                    {t} <span className={`text-xs ${t.length > 60 ? 'text-studio-wait' : 'text-studio-muted'}`}>{t.length} Zeichen</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label className={labelClass} htmlFor="p-desc">Beschreibung · {words} Wörter <span className="normal-case">(gut: 120–180)</span></label>
            <textarea id="p-desc" rows={9} className={fieldClass} value={fields.description} onChange={e => setFields(f => ({ ...f, description: e.target.value }))} />
          </div>
          <div>
            <label className={labelClass} htmlFor="p-chap">Kapitel <span className="normal-case">(eine Zeile: 00:00 Titel)</span></label>
            <textarea id="p-chap" rows={9} className={`${fieldClass} font-mono`} value={fields.chapters} onChange={e => setFields(f => ({ ...f, chapters: e.target.value }))} />
          </div>
        </div>
        <div>
          <label className={labelClass} htmlFor="p-tags">Suchbegriffe <span className="normal-case">(mit Komma getrennt)</span></label>
          <input id="p-tags" className={fieldClass} value={fields.tags} onChange={e => setFields(f => ({ ...f, tags: e.target.value }))} />
          <p className="mt-1 text-xs text-studio-muted">Für Podcast-Apps, Webseite und Suche.</p>
        </div>
        <div>
          <div className="flex items-center justify-between gap-2">
            <span className={labelClass}>Social-Media-Hashtags <span className="normal-case">(automatisch aus den Suchbegriffen)</span></span>
            <button type="button" disabled={!hashtags}
              onClick={async () => { await navigator.clipboard.writeText(hashtags); setHashCopied(true); setTimeout(() => setHashCopied(false), 2000); }}
              className={linkClass}>
              {hashCopied ? <Check className="h-3 w-3 text-studio-ok" /> : <Copy className="h-3 w-3" />} Kopieren
            </button>
          </div>
          <p className={`${fieldClass} min-h-[2.5rem] select-all text-studio-ink`} data-testid="hashtags">{hashtags || '–'}</p>
        </div>
        {autoSave}
      </section>

      <section className={cardClass}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className={sectionTitleClass}>Clips für Social Media</h2>
          <p className="text-sm text-studio-muted">{clips.filter(c => c.status === 'freigegeben').length} von {clips.length} freigegeben</p>
        </div>
        <ul className="space-y-2" data-testid="clip-list">
          {clips.map(c => (
            <li key={c.id} className={`rounded-surface border p-3 ${CLIP_STYLE[c.status]}`}>
              <div className="flex flex-wrap items-start gap-3">
                <div className="flex-1 min-w-[16rem]">
                  <p className="font-medium text-studio-ink">{c.headline ?? '(ohne Überschrift)'}</p>
                  <p className="text-xs text-studio-muted">
                    {c.kind && `${c.kind} · `}
                    {c.start_ms !== null ? fmtTime(c.start_ms) : '?'}–{c.end_ms !== null ? fmtTime(c.end_ms) : '?'}
                    {c.start_ms !== null && c.end_ms !== null && ` (${Math.round((c.end_ms - c.start_ms) / 1000)} s)`}
                  </p>
                </div>
                <div className="flex gap-1">
                  {c.status !== 'freigegeben' && !consentReason && (
                    <button disabled={busy} onClick={() => act(async () => { const u = await setClipStatus(c.id, 'freigegeben'); setClips(l => l.map(x => (x.id === u.id ? u : x))); })}
                      className={buttonClass('secondary', '', 'sm')}>Nehmen</button>
                  )}
                  {c.status !== 'verworfen' && (
                    <button disabled={busy} onClick={() => act(async () => { const u = await setClipStatus(c.id, 'verworfen'); setClips(l => l.map(x => (x.id === u.id ? u : x))); })}
                      className={buttonClass('secondary', '', 'sm')}>Nicht nehmen</button>
                  )}
                  {c.status !== 'vorschlag' && (
                    <button disabled={busy} onClick={() => act(async () => { const u = await setClipStatus(c.id, 'vorschlag'); setClips(l => l.map(x => (x.id === u.id ? u : x))); })}
                      className={buttonClass('quiet', '', 'sm')}>Zurücksetzen</button>
                  )}
                  <button aria-label="Clip löschen" disabled={busy}
                    onClick={async () => (await confirmDialog('Clip löschen?')) && act(async () => { await deleteClip(c.id); setClips(l => l.filter(x => x.id !== c.id)); })}
                    className={iconButtonClass(true)}><Trash2 className="h-4 w-4" /></button>
                </div>
              </div>
              {c.hook && <p className="mt-2 text-sm"><span className="text-studio-muted">Erste 3 Sekunden: </span>{c.hook}</p>}
              {c.quote && (
                <p className="mt-1 text-sm">
                  <span className="text-studio-muted">Kernsatz: </span>„{c.quote}“
                  <span className={`ml-2 text-xs ${c.quote_verified ? 'text-studio-ok' : 'text-studio-wait'}`}>
                    {c.quote_verified ? '✓ steht so im Text' : 'steht so nicht im Text, prüfen'}
                  </span>
                </p>
              )}
              {c.outro && <p className="mt-1 text-sm"><span className="text-studio-muted">Schluss: </span>{c.outro}</p>}
              {c.reason && <p className="mt-1 text-xs text-studio-muted">{c.reason}</p>}
            </li>
          ))}
        </ul>
        <details>
          <summary className="cursor-pointer text-sm text-studio-ink">Schnittplan fürs lange Video</summary>
          <textarea id="p-cut" rows={8} aria-label="Schnittplan" className={`${fieldClass} font-mono mt-2`} value={fields.cut_plan} onChange={e => setFields(f => ({ ...f, cut_plan: e.target.value }))} />
          <div className="mt-2">{autoSave}</div>
        </details>
      </section>
    </div>
  );
}
