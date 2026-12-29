import { errorText } from './errorText';
import { useCallback, useEffect, useState } from 'react';
import { Check, ClipboardCopy, Download, ExternalLink, Plus, Printer, Trash2 } from 'lucide-react';
import { buildNotebookPrompt, buildPersonalNotebookPrompt } from '../prompt';
import type { StudioMember, StudioTopic } from '../types';
import {
  addFact, AiSettings, applyPackageRun, createPackageRun, deleteFact, FACT_STATUS_LABELS, FactStatus, loadFacts,
  loadGuides, loadPackage, loadTemplates, loadRuns, saveGuide, setFactStatus, StudioFact, StudioGuide, StudioPackage, StudioRun,
} from '../ai';
import { AutoSave } from '../AutoSave';
import RunControls from '../RunControls';
import { guideFileName, guideToText, printGuide } from '../guideExport';
import { normalizeUrl } from '../../lib/linkParser';
import { download } from '../studioService';
import ToastMessages from './ToastMessages';
import { confirmDialog } from '../ui/confirm';
import { buttonClass, iconButtonClass, fieldClass, cardClass, sectionTitleClass } from '../ui/styles';

const hostOf = (url: string) => { try { return new URL(url).hostname; } catch { return url; } };

const FACT_BADGE: Record<FactStatus, string> = {
  ungeprueft: 'bg-studio-wait/10 text-studio-wait border-studio-wait/40',
  geprueft: 'bg-studio-ok/10 text-studio-ok border-studio-ok/40',
  falsch: 'bg-studio-danger/10 text-studio-danger border-studio-danger/40',
};

interface Props {
  topic: StudioTopic;
  archive: StudioTopic[];
  members: StudioMember[];
  currentMemberId: string | null;
  settings: AiSettings | null;
  onChanged: () => void;
}

/**
 * Schritt 2: persönliche Vorbereitung je Person (Migration 0012) und gemeinsame Fakten mit Quelle.
 * Wer „Mit KI erstellen“ drückt, bekommt eine Vorbereitung aus seinem Blickwinkel laut Stimmprofil.
 */
export default function PreparationStep({ topic, archive, members, currentMemberId, settings, onChanged }: Props) {
  const [pkg, setPkg] = useState<StudioPackage | null>(null);
  const [guides, setGuides] = useState<StudioGuide[]>([]);
  const [facts, setFacts] = useState<StudioFact[]>([]);
  const [runs, setRuns] = useState<StudioRun[]>([]);
  const [guide, setGuide] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [copiedPersonal, setCopiedPersonal] = useState(false);
  const [newFact, setNewFact] = useState({ claim: '', source_title: '', source_url: '', source_date: '' });

  const reload = useCallback(async () => {
    const [p, f, r, g] = await Promise.all([loadPackage(topic.id), loadFacts(topic.id), loadRuns(topic.id), loadGuides(topic.id)]);
    setPkg(p); setFacts(f); setRuns(r.filter(x => x.kind === 'paket')); setGuides(g);
    setGuide(g.find(x => x.member_id === currentMemberId)?.guide ?? '');
  }, [topic.id, currentMemberId]);
  useEffect(() => { reload().catch(e => setError(errorText(e))); }, [reload]);

  const act = async (fn: () => Promise<void>) => {
    setBusy(true); setError(null); setNotice(null);
    try { await fn(); onChanged(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  const unchecked = facts.filter(f => f.status === 'ungeprueft').length;

  const me = members.find(m => m.id === currentMemberId) ?? null;
  const partner = members.find(m => m.id !== currentMemberId) ?? null;
  const savedGuide = guides.find(g => g.member_id === currentMemberId)?.guide ?? '';
  const otherGuides = guides.filter(g => g.member_id !== currentMemberId && g.guide.trim());
  const nameOf = (id: string) => members.find(m => m.id === id)?.name ?? 'Mitglied';
  // Den Auftrag übernimmt die Person, die ihn gestartet hat
  const memberForRun = (run: StudioRun) =>
    members.find(m => m.email.toLowerCase() === (run.created_by_email ?? '').toLowerCase())?.id ?? currentMemberId;
  const myRuns = runs.filter(r => memberForRun(r) === currentMemberId);

  return (
    <div className="space-y-6">
      <ToastMessages error={error} notice={notice} />
      <section className={cardClass}>
        <h2 className={sectionTitleClass}>{me ? `Vorbereitung für ${me.name} erstellen` : 'Vorbereitung und Fakten erstellen'}</h2>
        <p className="text-sm text-studio-muted">
          Die KI schreibt dir einen persönlichen Spickzettel aus deinem Blickwinkel laut Stimmprofil: Einstieg, Hintergrund, deine Schwerpunkte und Fragen an {partner?.name ?? 'den anderen'}.
          {partner && ` ${partner.name} bekommt eigene Schwerpunkte, damit ihr euch ergänzt.`} Zahlen mit Quelle landen in der gemeinsamen Faktenliste; jede prüft ihr selbst.
        </p>
        <RunControls label="Meine Vorbereitung mit KI erstellen" settings={settings} onError={setError}          openLocalRun={myRuns.find(r => r.mode === 'lokal' && r.status === 'offen') ?? null}
          create={async mode => {
            if (!currentMemberId) throw new Error('Du bist nicht als Studio-Mitglied erkannt.');
            if (savedGuide.trim() && !(await confirmDialog('Deine Vorbereitung wird ersetzt, neue Fakten kommen zu den vorhandenen dazu. Weiter?', 'Ersetzen'))) throw new Error('Abgebrochen.');
            return createPackageRun(topic, archive, mode, { person: me?.name ?? 'Patrick', partner: partner?.name ?? 'Tobias' });
          }}
          apply={async done => {
            const memberId = memberForRun(done);
            if (!memberId) throw new Error('Unklar, für wen die Vorbereitung ist.');
            const { factCount } = await applyPackageRun(topic, archive, done, memberId);
            await reload(); onChanged();
            setNotice(`Fertig: Vorbereitung für ${nameOf(memberId)} und ${factCount} Fakten. Bitte jede Zahl prüfen.`);
          }} />
        <button onClick={async () => { await navigator.clipboard.writeText(pkg?.notebook_prompt || buildNotebookPrompt(topic, archive)); setCopied(true); setTimeout(() => setCopied(false), 2000); }}
          className={buttonClass('quiet', 'self-start', 'sm')}>
          {copied ? <Check className="h-4 w-4 text-studio-ok" /> : <ClipboardCopy className="h-4 w-4" />}
          Auftrag für NotebookLM kopieren (eigene Quellen dort hochladen)
        </button>
        {me && (
          <button onClick={() => act(async () => {
            const voice = (await loadTemplates()).find(t => t.key === 'stimmprofil')?.user_prompt ?? '';
            await navigator.clipboard.writeText(buildPersonalNotebookPrompt(topic, archive, me.name, partner?.name ?? 'Tobias', voice));
            setCopiedPersonal(true); setTimeout(() => setCopiedPersonal(false), 2000);
          })}
            className={buttonClass('quiet', 'self-start', 'sm')}>
            {copiedPersonal ? <Check className="h-4 w-4 text-studio-ok" /> : <ClipboardCopy className="h-4 w-4" />}
            Persönlichen Auftrag für NotebookLM kopieren ({me.name})
          </button>
        )}
      </section>

      <section className={cardClass}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className={sectionTitleClass}>{me ? `Deine Vorbereitung (${me.name})` : 'Deine Vorbereitung'}</h2>
          <div className="flex flex-wrap gap-2">
            {/* Für die Aufnahme: ausdrucken, als PDF speichern oder als Textdatei aufs Handy */}
            <button onClick={() => { if (!printGuide(topic, guide, facts)) setNotice('Druckansicht wurde blockiert. Bitte Pop-ups für diese Seite erlauben.'); }}
              disabled={!guide.trim()} title="Druckansicht öffnen – dort drucken oder „Als PDF speichern“"
              className={buttonClass('secondary')}>
              <Printer className="h-4 w-4" /> Drucken / PDF
            </button>
            <button onClick={() => download(guideFileName(topic), '\uFEFF' + guideToText(topic, guide, facts).replace(/\n/g, '\r\n'), 'text/plain;charset=utf-8')}
              disabled={!guide.trim()} title="Leitfaden mit Fakten als Textdatei herunterladen"
              className={buttonClass('secondary')}>
              <Download className="h-4 w-4" /> Als Datei
            </button>
            {currentMemberId && (
              <AutoSave value={guide} saved={savedGuide} className="self-center"
                save={async v => {
                  const g = await saveGuide(topic.id, currentMemberId, v);
                  setGuides(l => [...l.filter(x => x.member_id !== currentMemberId), g]);
                  onChanged();
                }} />
            )}
          </div>
        </div>
        <textarea rows={16} className={`${fieldClass} font-mono`} value={guide} onChange={e => setGuide(e.target.value)} aria-label="Deine Vorbereitung"
          disabled={!currentMemberId}
          placeholder="Noch keine Vorbereitung. Oben „Meine Vorbereitung mit KI erstellen“ oder hier selbst schreiben." />
        {otherGuides.map(g => (
          <details key={g.id} className="rounded-surface border border-studio-line p-3">
            <summary className="cursor-pointer text-sm text-studio-ink">Vorbereitung von {nameOf(g.member_id)} ansehen</summary>
            <pre className="mt-2 whitespace-pre-wrap font-sans text-sm text-studio-ink">{g.guide}</pre>
          </details>
        ))}
        {pkg?.guide?.trim() && (
          <details className="rounded-surface border border-studio-line p-3">
            <summary className="cursor-pointer text-sm text-studio-muted">Bisheriger gemeinsamer Leitfaden</summary>
            <pre className="mt-2 whitespace-pre-wrap font-sans text-sm text-studio-muted">{pkg.guide}</pre>
          </details>
        )}
      </section>

      <section className={cardClass}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className={sectionTitleClass}>Zahlen und Fakten</h2>
          <p className={`text-sm ${unchecked ? 'text-studio-wait' : 'text-studio-ok'}`} data-testid="fact-status">
            {facts.length === 0 ? 'Noch keine Fakten' : unchecked ? `${unchecked} von ${facts.length} noch ungeprüft` : 'Alle geprüft'}
          </p>
        </div>
        <p className="text-xs text-studio-muted">Quelle öffnen, Zahl und Datum vergleichen, dann auf „Geprüft“ oder „Falsch“ stellen.</p>
        <ul className="space-y-2">
          {facts.map(f => (
            <li key={f.id} className="rounded-surface border border-studio-line p-3">
              <div className="flex flex-wrap items-start gap-3">
                <p className="flex-1 min-w-[14rem] text-sm">{f.claim}</p>
                <select value={f.status} disabled={busy} aria-label="Prüfstatus"
                  onChange={e => act(async () => { const u = await setFactStatus(f.id, e.target.value as FactStatus); setFacts(l => l.map(x => (x.id === u.id ? u : x))); })}
                  className={`rounded-full border px-2 py-0.5 text-xs bg-transparent ${FACT_BADGE[f.status]}`}>
                  {(Object.keys(FACT_STATUS_LABELS) as FactStatus[]).map(s => <option key={s} value={s} className="bg-studio-panel">{FACT_STATUS_LABELS[s]}</option>)}
                </select>
                <button aria-label="Fakt löschen" disabled={busy}
                  onClick={async () => (await confirmDialog('Diesen Fakt löschen?')) && act(async () => { await deleteFact(f.id); setFacts(l => l.filter(x => x.id !== f.id)); })}
                  className={iconButtonClass(true)}><Trash2 className="h-4 w-4" /></button>
              </div>
              <p className="mt-1 text-xs text-studio-muted">
                {f.source_url ? (
                  // Quelle direkt anklickbar zum Gegenprüfen
                  <a href={f.source_url} target="_blank" rel="noopener noreferrer nofollow" title={f.source_url}
                    className="inline-flex items-center gap-1 text-studio-accent underline decoration-studio-accent/50 hover:decoration-studio-accent/50">
                    {f.source_title || hostOf(f.source_url)} <ExternalLink className="h-3 w-3" />
                  </a>
                ) : (
                  <span>{f.source_title ?? 'Quelle fehlt'}</span>
                )}
                {f.source_date && ` · ${f.source_date.split('-').reverse().join('.')}`}
                {f.source_url ? (
                  <span className="ml-2 break-all text-studio-muted">{f.source_url}</span>
                ) : (
                  // Ohne Link: Suche nach Aussage und Quelle, um sie selbst zu finden
                  <a href={`https://duckduckgo.com/?q=${encodeURIComponent([f.claim, f.source_title].filter(Boolean).join(' '))}`}
                    target="_blank" rel="noopener noreferrer nofollow"
                    className="ml-2 inline-flex items-center gap-1 text-studio-wait hover:underline">
                    kein Link – im Web suchen <ExternalLink className="h-3 w-3" />
                  </a>
                )}
                {!f.source_url && <span className="ml-2 rounded-control border border-studio-wait/40 px-1.5 text-xs text-studio-wait">nicht belegt</span>}
                {f.checked_by_email && ` · geprüft von ${f.checked_by_email}`}
              </p>
            </li>
          ))}
        </ul>
        <details className="pt-1">
          <summary className="cursor-pointer text-sm text-studio-ink">Fakt von Hand hinzufügen</summary>
          <div className="grid gap-2 md:grid-cols-[2fr_1fr_1fr_auto_auto] items-center pt-2">
            <input className={fieldClass} placeholder="Zahl oder Tatsache" aria-label="Zahl oder Tatsache" value={newFact.claim} onChange={e => setNewFact(n => ({ ...n, claim: e.target.value }))} />
            <input className={fieldClass} placeholder="Quelle" aria-label="Quelle" value={newFact.source_title} onChange={e => setNewFact(n => ({ ...n, source_title: e.target.value }))} />
            <input className={fieldClass} placeholder="https://…" aria-label="Adresse der Quelle" value={newFact.source_url} onChange={e => setNewFact(n => ({ ...n, source_url: e.target.value }))} />
            <input className={fieldClass} type="date" aria-label="Datum der Quelle" value={newFact.source_date} onChange={e => setNewFact(n => ({ ...n, source_date: e.target.value }))} />
            <button disabled={busy || !newFact.claim.trim()}
              onClick={() => act(async () => {
                const url = newFact.source_url.trim() ? normalizeUrl(newFact.source_url) : '';
                if (url === null) throw new Error('Das ist keine gültige Webadresse (z. B. www.beispiel.de/artikel).');
                const f = await addFact(topic.id, { claim: newFact.claim.trim(), source_title: newFact.source_title.trim() || null, source_url: url || null, source_date: newFact.source_date || null });
                setFacts(l => [...l, f]);
                setNewFact({ claim: '', source_title: '', source_url: '', source_date: '' });
              })}
              className={buttonClass('secondary')}><Plus className="h-4 w-4" /> Hinzufügen</button>
          </div>
        </details>
      </section>

      {runs.length > 0 && (
        <details className="text-sm text-studio-muted">
          <summary className="cursor-pointer">Bisherige KI-Aufträge ({runs.length})</summary>
          <ul className="mt-2 space-y-1">
            {runs.map(r => (
              <li key={r.id}>
                {new Date(r.created_at).toLocaleString('de-DE')} · {r.mode === 'server' ? 'Server' : 'kopiert'} · {r.status}
                {r.cost_usd !== null && ` · ${Number(r.cost_usd).toFixed(4)} USD`}{r.error && <span className="text-studio-danger"> · {r.error}</span>}
                {r.citations?.length ? <span className="block pl-4 text-xs">Quellen: {r.citations.map(c => <a key={c.url} href={c.url} target="_blank" rel="noopener noreferrer nofollow" className="mr-2 text-studio-accent hover:underline">{c.title}</a>)}</span> : null}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
