import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Check, ClipboardCopy, ExternalLink, Loader2, Plus, Save, Server, Laptop, Trash2 } from 'lucide-react';
import AdminNav from '../components/AdminNav';
import { loadStudio } from './studioService';
import { buildNotebookPrompt } from './prompt';
import type { StudioTopic } from './types';
import {
  addFact, AiSettings, applyPackageRun, completeLocalRun, createPackageRun, deleteFact, executeOnServer,
  FACT_STATUS_LABELS, FactStatus, loadFacts, loadPackage, loadRuns, loadSettings, localPromptText,
  monthCostUsd, savePackageGuide, setFactStatus, StudioFact, StudioPackage, StudioRun,
} from './ai';

const input = 'w-full rounded-lg bg-slate-800/80 border border-white/10 px-3 py-2 text-white text-sm focus:outline-none focus:border-cyan-400';
const btn = 'inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium disabled:opacity-50';

const FACT_BADGE: Record<FactStatus, string> = {
  ungeprueft: 'bg-amber-400/15 text-amber-200 border-amber-400/40',
  geprueft: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
  falsch: 'bg-rose-500/15 text-rose-200 border-rose-500/40',
};

function errorText(e: unknown) {
  return e && typeof e === 'object' && 'message' in e ? String((e as { message: string }).message) : 'Unbekannter Fehler';
}

function useCopy() {
  const [copied, setCopied] = useState<string | null>(null);
  const copy = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(c => (c === key ? null : c)), 2500);
  };
  return { copied, copy };
}

export default function PackagePage() {
  const { topicId = '' } = useParams();
  const [topic, setTopic] = useState<StudioTopic | null>(null);
  const [archive, setArchive] = useState<StudioTopic[]>([]);
  const [pkg, setPkg] = useState<StudioPackage | null>(null);
  const [facts, setFacts] = useState<StudioFact[]>([]);
  const [runs, setRuns] = useState<StudioRun[]>([]);
  const [settings, setSettings] = useState<AiSettings | null>(null);
  const [spent, setSpent] = useState(0);
  const [guide, setGuide] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [localRun, setLocalRun] = useState<StudioRun | null>(null);
  const [pasted, setPasted] = useState('');
  const [newFact, setNewFact] = useState({ claim: '', source_title: '', source_url: '', source_date: '' });
  const { copied, copy } = useCopy();

  const reload = useCallback(async () => {
    const [p, f, r] = await Promise.all([loadPackage(topicId), loadFacts(topicId), loadRuns(topicId)]);
    setPkg(p);
    setGuide(p?.guide ?? '');
    setFacts(f);
    setRuns(r);
    setLocalRun(r.find(x => x.mode === 'lokal' && x.status === 'offen') ?? null);
  }, [topicId]);

  useEffect(() => {
    (async () => {
      try {
        const studio = await loadStudio();
        const t = studio.topics.find(x => x.id === topicId) ?? null;
        setTopic(t);
        setArchive(studio.topics.filter(x => x.status === 'veroeffentlicht'));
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

  const notebookPrompt = useMemo(
    () => (topic ? pkg?.notebook_prompt || buildNotebookPrompt(topic, archive) : ''),
    [topic, archive, pkg],
  );

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await fn();
    } catch (e) {
      setError(errorText(e));
      await reload().catch(() => undefined);
    } finally {
      setBusy(false);
    }
  };

  const viaServer = () => run(async () => {
    if (!topic) return;
    if (facts.length && !window.confirm('Neue Fakten werden zu den vorhandenen hinzugefügt und der Leitfaden ersetzt. Fortfahren?')) return;
    const created = await createPackageRun(topic, archive, 'server');
    const done = await executeOnServer(created);
    const { factCount } = await applyPackageRun(topic, archive, done);
    setNotice(`Paket erstellt: Leitfaden und ${factCount} Fakten${done.cost_usd !== null ? `, Kosten ${done.cost_usd.toFixed(4)} USD` : ''}. Bitte jede Zahl prüfen.`);
    setSpent(await monthCostUsd());
    await reload();
  });

  const startLocal = () => run(async () => {
    if (!topic) return;
    const created = await createPackageRun(topic, archive, 'lokal');
    setLocalRun(created);
    setPasted('');
    await copy('lokal', localPromptText(created.system_prompt, created.prompt));
    setNotice('Prompt kopiert. In Claude oder Gemini einfügen, Antwort kopieren und unten einfügen.');
  });

  const finishLocal = () => run(async () => {
    if (!topic || !localRun) return;
    const done = await completeLocalRun(localRun, pasted);
    const { factCount } = await applyPackageRun(topic, archive, done);
    setNotice(`Ergebnis übernommen: Leitfaden und ${factCount} Fakten. Bitte jede Zahl prüfen.`);
    setLocalRun(null);
    setPasted('');
    await reload();
  });

  if (loading) {
    return <div className="min-h-screen bg-page-bg flex items-center justify-center"><Loader2 className="h-10 w-10 animate-spin text-cyan-400" /></div>;
  }

  const limitReached = settings ? spent >= Number(settings.monthly_limit_usd) : false;
  const unchecked = facts.filter(f => f.status === 'ungeprueft').length;

  return (
    <div className="min-h-screen bg-page-bg text-white">
      <AdminNav />
      <main className="mx-auto max-w-6xl px-4 md:px-8 py-8 space-y-6">
        <Link to="/admin/studio" className="inline-flex items-center gap-2 text-sm text-slate-400 hover:text-white">
          <ArrowLeft className="h-4 w-4" /> Redaktionsplan
        </Link>
        {!topic ? (
          <p className="text-rose-200">{error ?? 'Thema nicht gefunden.'}</p>
        ) : (
          <>
            <div>
              <p className="text-sm text-slate-400">Folgen-Paket</p>
              <h1 className="text-2xl md:text-3xl font-bold">
                {topic.episode_number !== null && <span className="text-slate-500 mr-2">#{topic.episode_number}</span>}
                {topic.title}
              </h1>
            </div>

            {error && <p className="rounded-lg bg-rose-500/15 border border-rose-500/40 px-3 py-2 text-rose-200 text-sm">{error}</p>}
            {notice && <p className="rounded-lg bg-emerald-500/10 border border-emerald-500/40 px-3 py-2 text-emerald-200 text-sm">{notice}</p>}

            <section className="rounded-2xl border border-white/10 bg-slate-900/70 p-5 space-y-4">
              <h2 className="text-lg font-semibold">Paket erstellen</h2>
              <div className="grid gap-4 md:grid-cols-2">
                <div className="rounded-xl border border-white/10 p-4 space-y-2">
                  <p className="font-medium flex items-center gap-2"><Server className="h-4 w-4 text-cyan-400" /> Über den Server (OpenRouter)</p>
                  <p className="text-sm text-slate-400">
                    Modell: {settings?.model || <span className="text-amber-200">noch keins gewählt</span>}
                    {settings?.web_search ? ' · mit Websuche' : ''}<br />
                    Diesen Monat: {spent.toFixed(2)} von {Number(settings?.monthly_limit_usd ?? 0).toFixed(2)} USD
                  </p>
                  <button onClick={viaServer} disabled={busy || !settings?.model || limitReached}
                    className={`${btn} bg-cyan-500 text-slate-900 hover:bg-cyan-400`}>
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Server className="h-4 w-4" />} Mit KI erstellen
                  </button>
                  {limitReached && <p className="text-xs text-amber-200">Monatslimit erreicht. Lokaler Modus geht weiterhin.</p>}
                </div>
                <div className="rounded-xl border border-white/10 p-4 space-y-2">
                  <p className="font-medium flex items-center gap-2"><Laptop className="h-4 w-4 text-cyan-400" /> Lokal mit Claude oder Gemini</p>
                  <p className="text-sm text-slate-400">Prompt kopieren, im Chat einfügen, Antwort hier einfügen. Kostet nichts extra.</p>
                  <button onClick={startLocal} disabled={busy}
                    className={`${btn} border border-white/15 text-slate-200 hover:bg-white/5`}>
                    {copied === 'lokal' ? <Check className="h-4 w-4 text-emerald-400" /> : <ClipboardCopy className="h-4 w-4" />}
                    {localRun ? 'Neuen Prompt kopieren' : 'Prompt kopieren'}
                  </button>
                  {localRun && (
                    <div className="space-y-2 pt-2">
                      <button onClick={() => copy('lokal', localPromptText(localRun.system_prompt, localRun.prompt))}
                        className="text-xs text-cyan-300 hover:underline">Offenen Prompt erneut kopieren</button>
                      <textarea rows={5} className={input} placeholder="Antwort aus dem Chat hier einfügen" value={pasted}
                        onChange={e => setPasted(e.target.value)} />
                      <button onClick={finishLocal} disabled={busy || !pasted.trim()}
                        className={`${btn} bg-cyan-500 text-slate-900 hover:bg-cyan-400`}>
                        <Save className="h-4 w-4" /> Ergebnis übernehmen
                      </button>
                    </div>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-sm">
                <button onClick={() => copy('nlm', notebookPrompt)}
                  className={`${btn} border border-white/15 text-slate-200 hover:bg-white/5`}>
                  {copied === 'nlm' ? <Check className="h-4 w-4 text-emerald-400" /> : <ClipboardCopy className="h-4 w-4" />}
                  NotebookLM-Prompt kopieren
                </button>
                <Link to="/admin/studio/einstellungen" className="text-slate-400 hover:text-white">Modell, Limit und Vorlagen einstellen</Link>
              </div>
            </section>

            <section className="rounded-2xl border border-white/10 bg-slate-900/70 p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-semibold">Gesprächsleitfaden</h2>
                <button onClick={() => run(async () => { setPkg(await savePackageGuide(topicId, guide)); setNotice('Leitfaden gespeichert.'); })}
                  disabled={busy || guide === (pkg?.guide ?? '')}
                  className={`${btn} border border-white/15 text-slate-200 hover:bg-white/5`}>
                  <Save className="h-4 w-4" /> Speichern
                </button>
              </div>
              <textarea rows={16} className={`${input} font-mono`} value={guide} onChange={e => setGuide(e.target.value)}
                placeholder="Noch kein Leitfaden. Oben „Mit KI erstellen“ oder den lokalen Modus nutzen, oder hier selbst schreiben." />
            </section>

            <section className="rounded-2xl border border-white/10 bg-slate-900/70 p-5 space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-lg font-semibold">Zahlen und Fakten</h2>
                <p className={`text-sm ${unchecked ? 'text-amber-200' : 'text-emerald-300'}`}>
                  {facts.length === 0 ? 'Noch keine Fakten' : unchecked ? `${unchecked} von ${facts.length} noch ungeprüft` : 'Alle geprüft'}
                </p>
              </div>
              <p className="text-xs text-slate-400">KI-Angaben gelten bis zur Prüfung als unbelegt. Quelle öffnen, Zahl und Datum vergleichen, dann Status setzen.</p>
              <ul className="space-y-2">
                {facts.map(f => (
                  <li key={f.id} className="rounded-xl border border-white/10 p-3">
                    <div className="flex flex-wrap items-start gap-3">
                      <p className="flex-1 min-w-[14rem] text-sm">{f.claim}</p>
                      <select value={f.status} disabled={busy}
                        onChange={e => run(async () => {
                          const u = await setFactStatus(f.id, e.target.value as FactStatus);
                          setFacts(list => list.map(x => (x.id === u.id ? u : x)));
                        })}
                        className={`rounded-full border px-2 py-0.5 text-xs bg-transparent ${FACT_BADGE[f.status]}`}>
                        {(Object.keys(FACT_STATUS_LABELS) as FactStatus[]).map(s => <option key={s} value={s} className="bg-slate-900">{FACT_STATUS_LABELS[s]}</option>)}
                      </select>
                      <button aria-label="Fakt löschen" disabled={busy}
                        onClick={() => window.confirm('Diesen Fakt löschen?') && run(async () => { await deleteFact(f.id); setFacts(l => l.filter(x => x.id !== f.id)); })}
                        className="text-slate-500 hover:text-rose-300"><Trash2 className="h-4 w-4" /></button>
                    </div>
                    <p className="mt-1 text-xs text-slate-400">
                      {f.source_title ?? 'Quelle fehlt'}
                      {f.source_date && ` · ${f.source_date.split('-').reverse().join('.')}`}
                      {f.source_url && (
                        <a href={f.source_url} target="_blank" rel="noopener noreferrer nofollow" className="ml-2 inline-flex items-center gap-1 text-cyan-300 hover:underline">
                          öffnen <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                      {f.checked_by_email && ` · geprüft von ${f.checked_by_email}`}
                    </p>
                  </li>
                ))}
              </ul>
              <div className="grid gap-2 md:grid-cols-[2fr_1fr_1fr_auto_auto] items-center pt-2">
                <input className={input} placeholder="Neuer Fakt" value={newFact.claim} onChange={e => setNewFact(n => ({ ...n, claim: e.target.value }))} />
                <input className={input} placeholder="Quelle" value={newFact.source_title} onChange={e => setNewFact(n => ({ ...n, source_title: e.target.value }))} />
                <input className={input} placeholder="https://…" value={newFact.source_url} onChange={e => setNewFact(n => ({ ...n, source_url: e.target.value }))} />
                <input className={input} type="date" value={newFact.source_date} onChange={e => setNewFact(n => ({ ...n, source_date: e.target.value }))} />
                <button disabled={busy || !newFact.claim.trim()}
                  onClick={() => run(async () => {
                    const url = newFact.source_url.trim();
                    if (url && !/^https?:\/\//i.test(url)) throw new Error('Der Link muss mit http:// oder https:// beginnen.');
                    const f = await addFact(topicId, {
                      claim: newFact.claim.trim(), source_title: newFact.source_title.trim() || null,
                      source_url: url || null, source_date: newFact.source_date || null,
                    });
                    setFacts(l => [...l, f]);
                    setNewFact({ claim: '', source_title: '', source_url: '', source_date: '' });
                  })}
                  className={`${btn} border border-white/15 text-slate-200 hover:bg-white/5`}><Plus className="h-4 w-4" /> Hinzufügen</button>
              </div>
            </section>

            {runs.length > 0 && (
              <section className="rounded-2xl border border-white/10 bg-slate-900/70 p-5">
                <h2 className="text-lg font-semibold mb-2">Verlauf der KI-Aufträge</h2>
                <ul className="text-sm text-slate-300 space-y-1">
                  {runs.map(r => (
                    <li key={r.id}>
                      {new Date(r.created_at).toLocaleString('de-DE')} · {r.mode === 'server' ? 'Server' : 'lokal'} · {r.status}
                      {r.model && ` · ${r.model}`}
                      {r.cost_usd !== null && ` · ${Number(r.cost_usd).toFixed(4)} USD`}
                      {r.error && <span className="text-rose-300"> · {r.error}</span>}
                      {r.citations && r.citations.length > 0 && (
                        <span className="block pl-4 text-xs text-slate-400">
                          Quellen der Websuche: {r.citations.map(c => (
                            <a key={c.url} href={c.url} target="_blank" rel="noopener noreferrer nofollow" className="mr-2 text-cyan-300 hover:underline">{c.title}</a>
                          ))}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}
