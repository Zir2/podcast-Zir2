import { useCallback, useEffect, useState } from 'react';
import { Check, ClipboardCopy, Download, ExternalLink, Plus, Printer, Save, Trash2 } from 'lucide-react';
import { buildNotebookPrompt } from '../prompt';
import type { StudioTopic } from '../types';
import {
  addFact, AiSettings, applyPackageRun, createPackageRun, deleteFact, FACT_STATUS_LABELS, FactStatus, loadFacts,
  loadPackage, loadRuns, savePackageGuide, setFactStatus, StudioFact, StudioPackage, StudioRun,
} from '../ai';
import RunControls from '../RunControls';
import { guideFileName, guideToText, printGuide } from '../guideExport';
import { normalizeUrl } from '../../lib/linkParser';
import { download } from '../studioService';
import { btn, card, errorText, input } from './ui';
import Notice from './Notice';

const hostOf = (url: string) => { try { return new URL(url).hostname; } catch { return url; } };

const FACT_BADGE: Record<FactStatus, string> = {
  ungeprueft: 'bg-amber-400/15 text-amber-200 border-amber-400/40',
  geprueft: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
  falsch: 'bg-rose-500/15 text-rose-200 border-rose-500/40',
};

interface Props {
  topic: StudioTopic;
  archive: StudioTopic[];
  settings: AiSettings | null;
  spent: number;
  onSpentChanged: () => void;
  onChanged: () => void;
}

/** Schritt 2: Gesprächsleitfaden und Fakten mit Quelle (früher „Folgen-Paket“). */
export default function PreparationStep({ topic, archive, settings, spent, onSpentChanged, onChanged }: Props) {
  const [pkg, setPkg] = useState<StudioPackage | null>(null);
  const [facts, setFacts] = useState<StudioFact[]>([]);
  const [runs, setRuns] = useState<StudioRun[]>([]);
  const [guide, setGuide] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [newFact, setNewFact] = useState({ claim: '', source_title: '', source_url: '', source_date: '' });

  const reload = useCallback(async () => {
    const [p, f, r] = await Promise.all([loadPackage(topic.id), loadFacts(topic.id), loadRuns(topic.id)]);
    setPkg(p); setGuide(p?.guide ?? ''); setFacts(f); setRuns(r.filter(x => x.kind === 'paket'));
  }, [topic.id]);
  useEffect(() => { reload().catch(e => setError(errorText(e))); }, [reload]);

  const act = async (fn: () => Promise<void>) => {
    setBusy(true); setError(null); setNotice(null);
    try { await fn(); onChanged(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  const unchecked = facts.filter(f => f.status === 'ungeprueft').length;

  return (
    <div className="space-y-6">
      <Notice error={error} notice={notice} />
      <section className={card}>
        <h2 className="text-lg font-semibold">Leitfaden und Fakten erstellen</h2>
        <p className="text-sm text-slate-400">Die KI schreibt aus Titel, Worum-es-geht und euren Notizen einen Gesprächsleitfaden und sammelt Zahlen mit Quelle. Jede Zahl prüft ihr danach selbst.</p>
        <RunControls label="Mit KI erstellen" settings={settings} spent={spent} onError={setError} onSpentChanged={onSpentChanged}
          openLocalRun={runs.find(r => r.mode === 'lokal' && r.status === 'offen') ?? null}
          create={async mode => {
            if (facts.length && !window.confirm('Der Leitfaden wird ersetzt, neue Fakten kommen zu den vorhandenen dazu. Weiter?')) throw new Error('Abgebrochen.');
            return createPackageRun(topic, archive, mode);
          }}
          apply={async done => {
            const { factCount } = await applyPackageRun(topic, archive, done);
            await reload(); onChanged();
            setNotice(`Fertig: Leitfaden und ${factCount} Fakten. Bitte jede Zahl prüfen.`);
          }} />
        <button onClick={async () => { await navigator.clipboard.writeText(pkg?.notebook_prompt || buildNotebookPrompt(topic, archive)); setCopied(true); setTimeout(() => setCopied(false), 2000); }}
          className="inline-flex items-center gap-2 text-sm text-slate-300 hover:text-white">
          {copied ? <Check className="h-4 w-4 text-emerald-400" /> : <ClipboardCopy className="h-4 w-4" />}
          Auftrag für NotebookLM kopieren (eigene Quellen dort hochladen)
        </button>
      </section>

      <section className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Gesprächsleitfaden</h2>
          <div className="flex flex-wrap gap-2">
            {/* Für die Aufnahme: ausdrucken, als PDF speichern oder als Textdatei aufs Handy */}
            <button onClick={() => { if (!printGuide(topic, guide, facts)) setNotice('Druckansicht wurde blockiert. Bitte Pop-ups für diese Seite erlauben.'); }}
              disabled={!guide.trim()} title="Druckansicht öffnen – dort drucken oder „Als PDF speichern“"
              className={`${btn} border border-white/15 text-slate-200 hover:bg-white/5`}>
              <Printer className="h-4 w-4" /> Drucken / PDF
            </button>
            <button onClick={() => download(guideFileName(topic), '\uFEFF' + guideToText(topic, guide, facts).replace(/\n/g, '\r\n'), 'text/plain;charset=utf-8')}
              disabled={!guide.trim()} title="Leitfaden mit Fakten als Textdatei herunterladen"
              className={`${btn} border border-white/15 text-slate-200 hover:bg-white/5`}>
              <Download className="h-4 w-4" /> Als Datei
            </button>
            <button onClick={() => act(async () => { setPkg(await savePackageGuide(topic.id, guide)); setNotice('Leitfaden gespeichert.'); })}
              disabled={busy || guide === (pkg?.guide ?? '')} title={guide === (pkg?.guide ?? '') ? 'Gespeichert – erst nach einer Änderung wieder aktiv' : 'Änderungen speichern'}
              className={`${btn} border border-white/15 text-slate-200 hover:bg-white/5`}>
              <Save className="h-4 w-4" /> Speichern
            </button>
          </div>
        </div>
        {guide !== (pkg?.guide ?? '') && <p className="text-xs text-amber-200">Ungespeicherte Änderungen – Drucken und Datei nehmen schon den aktuellen Text.</p>}
        <textarea rows={16} className={`${input} font-mono`} value={guide} onChange={e => setGuide(e.target.value)} aria-label="Gesprächsleitfaden"
          placeholder="Noch kein Leitfaden. Oben „Mit KI erstellen“ oder hier selbst schreiben." />
      </section>

      <section className={card}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold">Zahlen und Fakten</h2>
          <p className={`text-sm ${unchecked ? 'text-amber-200' : 'text-emerald-300'}`} data-testid="fact-status">
            {facts.length === 0 ? 'Noch keine Fakten' : unchecked ? `${unchecked} von ${facts.length} noch ungeprüft` : 'Alle geprüft'}
          </p>
        </div>
        <p className="text-xs text-slate-400">Quelle öffnen, Zahl und Datum vergleichen, dann auf „Geprüft“ oder „Falsch“ stellen.</p>
        <ul className="space-y-2">
          {facts.map(f => (
            <li key={f.id} className="rounded-xl border border-white/10 p-3">
              <div className="flex flex-wrap items-start gap-3">
                <p className="flex-1 min-w-[14rem] text-sm">{f.claim}</p>
                <select value={f.status} disabled={busy} aria-label="Prüfstatus"
                  onChange={e => act(async () => { const u = await setFactStatus(f.id, e.target.value as FactStatus); setFacts(l => l.map(x => (x.id === u.id ? u : x))); })}
                  className={`rounded-full border px-2 py-0.5 text-xs bg-transparent ${FACT_BADGE[f.status]}`}>
                  {(Object.keys(FACT_STATUS_LABELS) as FactStatus[]).map(s => <option key={s} value={s} className="bg-slate-900">{FACT_STATUS_LABELS[s]}</option>)}
                </select>
                <button aria-label="Fakt löschen" disabled={busy}
                  onClick={() => window.confirm('Diesen Fakt löschen?') && act(async () => { await deleteFact(f.id); setFacts(l => l.filter(x => x.id !== f.id)); })}
                  className="text-slate-500 hover:text-rose-300"><Trash2 className="h-4 w-4" /></button>
              </div>
              <p className="mt-1 text-xs text-slate-400">
                {f.source_url ? (
                  // Quelle direkt anklickbar zum Gegenprüfen
                  <a href={f.source_url} target="_blank" rel="noopener noreferrer nofollow" title={f.source_url}
                    className="inline-flex items-center gap-1 text-cyan-300 underline decoration-cyan-300/40 hover:decoration-cyan-300">
                    {f.source_title || hostOf(f.source_url)} <ExternalLink className="h-3 w-3" />
                  </a>
                ) : (
                  <span>{f.source_title ?? 'Quelle fehlt'}</span>
                )}
                {f.source_date && ` · ${f.source_date.split('-').reverse().join('.')}`}
                {f.source_url ? (
                  <span className="ml-2 break-all text-slate-500">{f.source_url}</span>
                ) : (
                  // Ohne Link: Suche nach Aussage und Quelle, um sie selbst zu finden
                  <a href={`https://duckduckgo.com/?q=${encodeURIComponent([f.claim, f.source_title].filter(Boolean).join(' '))}`}
                    target="_blank" rel="noopener noreferrer nofollow"
                    className="ml-2 inline-flex items-center gap-1 text-amber-200 hover:underline">
                    kein Link – im Web suchen <ExternalLink className="h-3 w-3" />
                  </a>
                )}
                {!f.source_url && <span className="ml-2 rounded border border-amber-400/40 px-1.5 text-[11px] text-amber-200">nicht belegt</span>}
                {f.checked_by_email && ` · geprüft von ${f.checked_by_email}`}
              </p>
            </li>
          ))}
        </ul>
        <details className="pt-1">
          <summary className="cursor-pointer text-sm text-slate-300">Fakt von Hand hinzufügen</summary>
          <div className="grid gap-2 md:grid-cols-[2fr_1fr_1fr_auto_auto] items-center pt-2">
            <input className={input} placeholder="Zahl oder Tatsache" value={newFact.claim} onChange={e => setNewFact(n => ({ ...n, claim: e.target.value }))} />
            <input className={input} placeholder="Quelle" value={newFact.source_title} onChange={e => setNewFact(n => ({ ...n, source_title: e.target.value }))} />
            <input className={input} placeholder="https://…" value={newFact.source_url} onChange={e => setNewFact(n => ({ ...n, source_url: e.target.value }))} />
            <input className={input} type="date" aria-label="Datum der Quelle" value={newFact.source_date} onChange={e => setNewFact(n => ({ ...n, source_date: e.target.value }))} />
            <button disabled={busy || !newFact.claim.trim()}
              onClick={() => act(async () => {
                const url = newFact.source_url.trim() ? normalizeUrl(newFact.source_url) : '';
                if (url === null) throw new Error('Das ist keine gültige Webadresse (z. B. www.beispiel.de/artikel).');
                const f = await addFact(topic.id, { claim: newFact.claim.trim(), source_title: newFact.source_title.trim() || null, source_url: url || null, source_date: newFact.source_date || null });
                setFacts(l => [...l, f]);
                setNewFact({ claim: '', source_title: '', source_url: '', source_date: '' });
              })}
              className={`${btn} border border-white/15 text-slate-200 hover:bg-white/5`}><Plus className="h-4 w-4" /> Hinzufügen</button>
          </div>
        </details>
      </section>

      {runs.length > 0 && (
        <details className="text-sm text-slate-400">
          <summary className="cursor-pointer">Bisherige KI-Aufträge ({runs.length})</summary>
          <ul className="mt-2 space-y-1">
            {runs.map(r => (
              <li key={r.id}>
                {new Date(r.created_at).toLocaleString('de-DE')} · {r.mode === 'server' ? 'Server' : 'kopiert'} · {r.status}
                {r.cost_usd !== null && ` · ${Number(r.cost_usd).toFixed(4)} USD`}{r.error && <span className="text-rose-300"> · {r.error}</span>}
                {r.citations?.length ? <span className="block pl-4 text-xs">Quellen: {r.citations.map(c => <a key={c.url} href={c.url} target="_blank" rel="noopener noreferrer nofollow" className="mr-2 text-cyan-300 hover:underline">{c.title}</a>)}</span> : null}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
