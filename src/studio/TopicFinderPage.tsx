import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Check, ClipboardCopy, Laptop, Loader2, Save, Server, Sparkles } from 'lucide-react';
import AdminNav from '../components/AdminNav';
import { loadStudio } from './studioService';
import type { StudioTopic } from './types';
import { AiSettings, completeLocalRun, executeOnServer, loadSettings, localPromptText, monthCostUsd, StudioRun } from './ai';
import { ArchiveEpisode, frequentTermsWithoutEpisode, loadArchive } from './archive';
import { applyTopicsRun, createTopicsRun, loadTopicRuns, Pattern, successPattern } from './topicFinder';

const btn = 'inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium disabled:opacity-50';
const PATTERN_CLASS: Record<Pattern, string> = {
  pushen: 'text-emerald-300',
  halten: 'text-slate-300',
  pausieren: 'text-rose-300',
};

function errorText(e: unknown) {
  return e && typeof e === 'object' && 'message' in e ? String((e as { message: string }).message) : 'Unbekannter Fehler';
}

export default function TopicFinderPage() {
  const [topics, setTopics] = useState<StudioTopic[]>([]);
  const [archive, setArchive] = useState<ArchiveEpisode[]>([]);
  const [archiveError, setArchiveError] = useState<string | null>(null);
  const [settings, setSettings] = useState<AiSettings | null>(null);
  const [spent, setSpent] = useState(0);
  const [runs, setRuns] = useState<StudioRun[]>([]);
  const [count, setCount] = useState(5);
  const [localRun, setLocalRun] = useState<StudioRun | null>(null);
  const [pasted, setPasted] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ created: StudioTopic[]; skipped: string[] } | null>(null);

  const reloadRuns = useCallback(async () => {
    const r = await loadTopicRuns();
    setRuns(r);
    setLocalRun(r.find(x => x.mode === 'lokal' && x.status === 'offen') ?? null);
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const [studio, s, c] = await Promise.all([loadStudio(), loadSettings(), monthCostUsd()]);
        setTopics(studio.topics);
        setSettings(s);
        setSpent(c);
        await reloadRuns();
      } catch (e) {
        setError(errorText(e));
      } finally {
        setLoading(false);
      }
      loadArchive().then(setArchive).catch(e => setArchiveError(errorText(e)));
    })();
  }, [reloadRuns]);

  const pattern = useMemo(() => successPattern(topics.filter(t => t.status === 'veroeffentlicht')), [topics]);
  const terms = useMemo(() => frequentTermsWithoutEpisode(archive, 20), [archive]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError(null); setNotice(null);
    try { await fn(); } catch (e) { setError(errorText(e)); await reloadRuns().catch(() => undefined); } finally { setBusy(false); }
  };

  const finish = async (done: StudioRun) => {
    const res = await applyTopicsRun(done, topics);
    setTopics(t => [...res.created, ...t]);
    setNotice(res);
    setSpent(await monthCostUsd());
    await reloadRuns();
  };

  const copyPrompt = async (r: StudioRun) => {
    await navigator.clipboard.writeText(localPromptText(r.system_prompt, r.prompt));
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  if (loading) {
    return <div className="min-h-screen bg-page-bg flex items-center justify-center"><Loader2 className="h-10 w-10 animate-spin text-cyan-400" /></div>;
  }

  const limitReached = settings ? spent >= Number(settings.monthly_limit_usd) : false;

  return (
    <div className="min-h-screen bg-page-bg text-white">
      <AdminNav />
      <main className="mx-auto max-w-6xl px-4 md:px-8 py-8 space-y-6">
        <Link to="/admin/studio" className="inline-flex items-center gap-2 text-sm text-slate-400 hover:text-white">
          <ArrowLeft className="h-4 w-4" /> Redaktionsplan
        </Link>
        <div>
          <h1 className="text-2xl md:text-3xl font-bold">Themen suchen</h1>
          <p className="text-slate-400 mt-1 text-sm">
            Neue Vorschläge auf Basis eurer Abrufe, häufiger Begriffe aus den Transkripten und der vorhandenen Planung.
            Vorschläge landen unter „Themenideen“; bestehende Themen werden nie verändert.
          </p>
        </div>

        {error && <p className="rounded-lg bg-rose-500/15 border border-rose-500/40 px-3 py-2 text-rose-200 text-sm">{error}</p>}
        {notice && (
          <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/40 px-3 py-2 text-emerald-100 text-sm" data-testid="finder-result">
            <p>{notice.created.length} neue Vorschläge angelegt{notice.skipped.length ? `, ${notice.skipped.length} übersprungen (gibt es schon)` : ''}.</p>
            <ul className="list-disc pl-5 mt-1">{notice.created.map(t => <li key={t.id}>{t.title}</li>)}</ul>
            <Link to="/admin/studio" className="text-cyan-300 hover:underline">Zu den Themenideen</Link>
          </div>
        )}

        <section className="rounded-2xl border border-white/10 bg-slate-900/70 p-5 space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <label className="text-sm text-slate-300">Anzahl Vorschläge
              <select value={count} onChange={e => setCount(Number(e.target.value))}
                className="ml-2 rounded bg-slate-800 border border-white/15 px-2 py-1 text-white">
                {[3, 5, 8, 10].map(n => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
            {archiveError && <span className="text-xs text-amber-200">Archiv nicht geladen, Suche ohne Transkript-Begriffe.</span>}
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-white/10 p-4 space-y-2">
              <p className="font-medium flex items-center gap-2"><Server className="h-4 w-4 text-cyan-400" /> Über den Server</p>
              <p className="text-sm text-slate-400">
                Modell: {settings?.model || <span className="text-amber-200">noch keins gewählt</span>}{settings?.web_search ? ' · mit Websuche' : ''}<br />
                Diesen Monat: {spent.toFixed(2)} von {Number(settings?.monthly_limit_usd ?? 0).toFixed(2)} USD
              </p>
              <button disabled={busy || !settings?.model || limitReached}
                onClick={() => run(async () => finish(await executeOnServer(await createTopicsRun(topics, archive, 'server', count))))}
                className={`${btn} bg-cyan-500 text-slate-900 hover:bg-cyan-400`}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />} Themen suchen
              </button>
            </div>
            <div className="rounded-xl border border-white/10 p-4 space-y-2">
              <p className="font-medium flex items-center gap-2"><Laptop className="h-4 w-4 text-cyan-400" /> Lokal mit Claude oder Gemini</p>
              <button disabled={busy}
                onClick={() => run(async () => {
                  const r = await createTopicsRun(topics, archive, 'lokal', count);
                  setLocalRun(r); setPasted('');
                  await copyPrompt(r);
                })}
                className={`${btn} border border-white/15 text-slate-200 hover:bg-white/5`}>
                {copied ? <Check className="h-4 w-4 text-emerald-400" /> : <ClipboardCopy className="h-4 w-4" />}
                {localRun ? 'Neuen Prompt kopieren' : 'Prompt kopieren'}
              </button>
              {localRun && (
                <div className="space-y-2">
                  <textarea rows={5} value={pasted} onChange={e => setPasted(e.target.value)} placeholder="Antwort aus dem Chat hier einfügen"
                    className="w-full rounded-lg bg-slate-800/80 border border-white/10 px-3 py-2 text-white text-sm focus:outline-none focus:border-cyan-400" />
                  <button disabled={busy || !pasted.trim()}
                    onClick={() => run(async () => { await finish(await completeLocalRun(localRun, pasted)); setPasted(''); setLocalRun(null); })}
                    className={`${btn} bg-cyan-500 text-slate-900 hover:bg-cyan-400`}><Save className="h-4 w-4" /> Vorschläge übernehmen</button>
                </div>
              )}
            </div>
          </div>
        </section>

        <div className="grid gap-6 lg:grid-cols-2">
          <section className="rounded-2xl border border-white/10 bg-slate-900/70 p-5">
            <h2 className="text-lg font-semibold mb-1">Erfolgsmuster</h2>
            <p className="text-xs text-slate-400 mb-3">Abrufe der ersten 7 Tage; pushen ab 130 % des Medians, pausieren bis 70 %.</p>
            <ul className="text-sm space-y-1 max-h-96 overflow-auto pr-2">
              {pattern.map(r => (
                <li key={r.number} className="flex justify-between gap-3">
                  <span className="truncate"><span className="text-slate-500">#{r.number}</span> {r.title}</span>
                  <span className={`shrink-0 ${r.pattern ? PATTERN_CLASS[r.pattern] : 'text-slate-500'}`}>{r.views ?? '–'} {r.pattern ?? ''}</span>
                </li>
              ))}
            </ul>
          </section>
          <section className="rounded-2xl border border-white/10 bg-slate-900/70 p-5">
            <h2 className="text-lg font-semibold mb-1">Oft erwähnt, nie eigene Folge</h2>
            <p className="text-xs text-slate-400 mb-3">Begriffe aus den Transkripten, die in keinem Folgentitel vorkommen.</p>
            {archive.length === 0 && !archiveError ? <Loader2 className="h-5 w-5 animate-spin text-cyan-400" /> : (
              <ul className="text-sm space-y-1 max-h-96 overflow-auto pr-2">
                {terms.map(t => (
                  <li key={t.term} className="flex justify-between gap-3">
                    <span>{t.term}</span><span className="text-slate-400">{t.episodes.length} Folgen</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {runs.length > 0 && (
          <section className="rounded-2xl border border-white/10 bg-slate-900/70 p-5">
            <h2 className="text-lg font-semibold mb-2">Letzte Suchläufe</h2>
            <ul className="text-sm text-slate-300 space-y-1">
              {runs.map(r => (
                <li key={r.id}>
                  {new Date(r.created_at).toLocaleString('de-DE')} · {r.mode === 'server' ? 'Server' : 'lokal'} · {r.status}
                  {r.model && ` · ${r.model}`}{r.cost_usd !== null && ` · ${Number(r.cost_usd).toFixed(4)} USD`}
                  {r.error && <span className="text-rose-300"> · {r.error}</span>}
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </div>
  );
}
