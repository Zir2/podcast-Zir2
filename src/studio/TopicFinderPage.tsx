import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ExternalLink, Lightbulb, Loader2, Search } from 'lucide-react';
import RunControls from './RunControls';
import AdminNav from '../components/AdminNav';
import { createTopic, loadStudio } from './studioService';
import type { StudioTopic } from './types';
import { AiSettings, loadSettings, monthCostUsd, StudioRun } from './ai';
import {
  ArchiveEpisode,
  CollectedLink,
  collectArchiveLinks,
  frequentTermsWithoutEpisode,
  loadArchive,
  parseSearchTerms,
} from './archive';
import { applyTopicsRun, createTopicsRun, loadTopicRuns, Pattern, successPattern } from './topicFinder';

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
  const [linkFilter, setLinkFilter] = useState('');
  const [creatingFromLink, setCreatingFromLink] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ created: StudioTopic[]; skipped: string[] } | null>(null);

  const reloadRuns = useCallback(async () => {
    setRuns(await loadTopicRuns());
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
  const allLinks = useMemo(() => collectArchiveLinks(archive, topics), [archive, topics]);
  const filteredLinks = useMemo(() => {
    const searchTerms = parseSearchTerms(linkFilter);
    if (searchTerms.length === 0) return allLinks;
    return allLinks.filter(l => {
      const hay = `${l.episodeNumber !== null ? `#${l.episodeNumber}` : ''} ${l.contextTitle} ${l.title} ${l.description} ${l.url}`.toLowerCase();
      return searchTerms.every(t => hay.includes(t));
    });
  }, [allLinks, linkFilter]);

  const handleIdeaFromLink = async (l: CollectedLink) => {
    setCreatingFromLink(l.url);
    setError(null);
    try {
      const ref = l.episodeNumber !== null ? `Folge #${l.episodeNumber} („${l.contextTitle}“)` : `„${l.contextTitle}“`;
      const created = await createTopic({
        episode_number: null,
        title: `Neuer Blick: ${l.title}`.slice(0, 180),
        status: 'vorschlag',
        recording_date: null,
        publish_date: null,
        summary: `Anknüpfung an ${ref} – was hat sich rund um diese Quelle seitdem verändert?`,
        notes: `Aus ${ref}:\n- ${l.title}: ${l.url}${l.description ? ` (${l.description})` : ''}`,
        duration_minutes: null,
        transcript_state: null,
        views_first_7_days: null,
      });
      setTopics(prev => [created, ...prev]);
      setNotice({ created: [created], skipped: [] });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setCreatingFromLink(null);
    }
  };

  const finish = async (done: StudioRun) => {
    setNotice(null);
    const res = await applyTopicsRun(done, topics);
    setTopics(t => [...res.created, ...t]);
    setNotice(res);
    setSpent(await monthCostUsd());
    await reloadRuns();
  };

  if (loading) {
    return <div className="min-h-screen bg-page-bg flex items-center justify-center"><Loader2 className="h-10 w-10 animate-spin text-cyan-400" /></div>;
  }


  return (
    <div className="min-h-screen bg-page-bg text-white">
      <AdminNav />
      <main className="mx-auto max-w-6xl px-4 md:px-8 py-8 space-y-6">
        <Link to="/admin/studio" className="inline-flex items-center gap-2 text-sm text-slate-400 hover:text-white">
          <ArrowLeft className="h-4 w-4" /> Alle Themen
        </Link>
        <div>
          <h1 className="text-2xl md:text-3xl font-bold">Themen suchen</h1>
          <p className="text-slate-400 mt-1 text-sm">
            Neue Vorschläge auf Basis eurer Abrufe, häufiger Begriffe aus den Transkripten, gesammelter Links aus früheren Folgen und der vorhandenen Planung.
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
          <RunControls label="Themen mit KI suchen" settings={settings} spent={spent} onError={setError}
            onSpentChanged={async () => setSpent(await monthCostUsd())}
            openLocalRun={runs.find(x => x.mode === 'lokal' && x.status === 'offen') ?? null}
            create={mode => createTopicsRun(topics, archive, mode, count)}
            apply={finish} />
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
            <p className="text-xs text-slate-400 mb-3">Wiederkehrende Substantive & Fachbegriffe aus euren Gesprächen, die in keinem Folgentitel stehen.</p>
            {archive.length === 0 && !archiveError ? <Loader2 className="h-5 w-5 animate-spin text-cyan-400" /> : (
              <ul className="text-sm space-y-1.5 max-h-96 overflow-auto pr-2">
                {terms.map(t => (
                  <li key={t.term} className="flex items-baseline justify-between gap-3">
                    <span className="font-medium text-slate-200">{t.label ?? t.term}</span>
                    <span className="text-xs text-slate-400 text-right">
                      {t.episodes.length} Folgen ({t.episodes.map(n => `#${n}`).join(', ')})
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <section className="rounded-2xl border border-white/10 bg-slate-900/70 p-5 space-y-3" data-testid="collected-links-panel">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold">Gesammelte Links aus Folgen & Recherche ({allLinks.length})</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Fließen automatisch in „Themen mit KI suchen“ ein. Du kannst hier auch direkt nach alten Quellen filtern und mit einem Klick eine neue Themenidee anlegen.
              </p>
            </div>
            <Link to="/admin/links" className="text-xs text-cyan-300 hover:underline">
              Links verwalten
            </Link>
          </div>
          <label className="relative block">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
            <input
              value={linkFilter}
              onChange={e => setLinkFilter(e.target.value)}
              placeholder="Gesammelte Links nach Stichwort, Folge oder Domain durchsuchen …"
              className="w-full rounded-lg bg-slate-800/80 border border-white/10 pl-9 pr-3 py-2 text-sm text-white focus:outline-none focus:border-cyan-400"
            />
          </label>
          {filteredLinks.length === 0 ? (
            <p className="text-sm text-slate-400 py-2">
              {allLinks.length === 0
                ? 'Noch keine Links zu Folgen oder Themen gespeichert.'
                : 'Kein gespeicherter Link passt zum Filter.'}
            </p>
          ) : (
            <ul className="space-y-2 max-h-80 overflow-auto pr-1">
              {filteredLinks.map(l => (
                <li
                  key={`${l.episodeNumber ?? l.topicId ?? 'x'}-${l.url}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-slate-950/40 px-3 py-2 text-sm">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <a
                        href={l.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-cyan-300 hover:underline">
                        <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                        {l.title}
                      </a>
                      <span className="text-xs text-slate-500">
                        {l.episodeNumber !== null ? `#${l.episodeNumber} ` : ''}{l.contextTitle}
                      </span>
                    </div>
                    {l.description && <p className="text-xs text-slate-400 mt-0.5">{l.description}</p>}
                  </div>
                  <button
                    type="button"
                    disabled={creatingFromLink === l.url}
                    onClick={() => handleIdeaFromLink(l)}
                    className="inline-flex items-center gap-1 rounded-lg border border-cyan-400/40 bg-cyan-400/10 px-2.5 py-1 text-xs text-cyan-200 hover:bg-cyan-400/20 shrink-0 disabled:opacity-50">
                    <Lightbulb className="h-3.5 w-3.5" /> Neue Idee daraus
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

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
