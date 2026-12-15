import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ExternalLink, Lightbulb, Link as LinkIcon, Loader2, Search } from 'lucide-react';
import AdminNav from '../components/AdminNav';
import { useDebounce } from '../hooks/useDebounce';
import {
  ArchiveEpisode,
  ArchiveLink,
  collectArchiveLinks,
  loadArchive,
  parseSearchTerms,
  searchArchive,
} from './archive';
import { createTopic, loadStudio } from './studioService';
import type { StudioTopic } from './types';

function buildFollowUpNotes(episodeNumber: number, episodeTitle: string, links: ArchiveLink[]): string {
  const header = `Anknüpfung an Folge #${episodeNumber} („${episodeTitle}“) — prüfen, was sich seitdem verändert hat.`;
  if (links.length === 0) return header;
  const lines = links.map(l => `- ${l.title}: ${l.url}${l.description ? ` (${l.description})` : ''}`);
  return `${header}\n\nDamalige Links & Quellen:\n${lines.join('\n')}`;
}

export default function ArchivePage() {
  const [episodes, setEpisodes] = useState<ArchiveEpisode[]>([]);
  const [topics, setTopics] = useState<StudioTopic[]>([]);
  const [loading, setLoading] = useState(true);
  const [creatingFor, setCreatingFor] = useState<string | null>(null);
  const [createdIdea, setCreatedIdea] = useState<StudioTopic | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const q = useDebounce(query, 250);

  useEffect(() => {
    Promise.all([
      loadArchive(),
      loadStudio().then(s => s.topics).catch(() => [] as StudioTopic[]),
    ])
      .then(([eps, tps]) => {
        setEpisodes(eps);
        setTopics(tps);
      })
      .catch(e => setError(e?.message ?? 'Laden fehlgeschlagen'))
      .finally(() => setLoading(false));
  }, []);

  const hits = useMemo(() => searchArchive(episodes, q), [episodes, q]);
  const allLinks = useMemo(() => collectArchiveLinks(episodes, topics), [episodes, topics]);
  const unpublishedLinkHits = useMemo(() => {
    const terms = parseSearchTerms(q);
    if (terms.length === 0) return [];
    const hitNumbers = new Set(hits.map(h => h.episode.number));
    return allLinks.filter(l => {
      if (l.episodeNumber !== null && hitNumbers.has(l.episodeNumber)) return false;
      const hay = `${l.contextTitle} ${l.title} ${l.description} ${l.url}`.toLowerCase();
      return terms.every(t => hay.includes(t));
    });
  }, [allLinks, hits, q]);

  const withTranscript = episodes.filter(e => e.transcript.trim()).length;
  const totalEpisodeLinks = episodes.reduce((sum, e) => sum + (e.links?.length ?? 0), 0);

  const handleCreateFollowUp = async (ep: ArchiveEpisode) => {
    setCreatingFor(ep.id);
    setError(null);
    try {
      const links = ep.links ?? [];
      const created = await createTopic({
        episode_number: null,
        title: `Update zu #${ep.number}: ${ep.title}`.slice(0, 180),
        status: 'vorschlag',
        recording_date: null,
        publish_date: null,
        summary: `Fortsetzung zu Folge #${ep.number} – was hat sich seit der Veröffentlichung verändert?`,
        notes: buildFollowUpNotes(ep.number, ep.title, links),
        duration_minutes: null,
        transcript_state: null,
        views_first_7_days: null,
      });
      setTopics(prev => [created, ...prev]);
      setCreatedIdea(created);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Themenidee konnte nicht angelegt werden');
    } finally {
      setCreatingFor(null);
    }
  };

  return (
    <div className="min-h-screen bg-page-bg text-white">
      <AdminNav />
      <main className="mx-auto max-w-5xl px-4 md:px-8 py-8 space-y-6">
        <Link to="/admin/studio" className="inline-flex items-center gap-2 text-sm text-slate-400 hover:text-white">
          <ArrowLeft className="h-4 w-4" /> Alle Themen
        </Link>
        <div>
          <h1 className="text-2xl md:text-3xl font-bold">In alten Folgen & Links suchen</h1>
          <p className="text-slate-400 mt-1 text-sm">
            Durchsucht Titel, Beschreibung, Transkript und angehängte Links aller {episodes.length} Folgen
            ({withTranscript} mit Transkript, {totalEpisodeLinks} gespeicherte Folgen-Links).
            Mehrere Wörter müssen alle vorkommen; "in Anführungszeichen" sucht die genaue Wortfolge.
          </p>
        </div>
        <label className="relative block">
          <Search className="absolute left-3 top-3 h-4 w-4 text-slate-500" />
          <input autoFocus value={query} onChange={e => setQuery(e.target.value)} placeholder='z. B. Robotaxi, Domainname oder "Made in Germany"'
            className="w-full rounded-lg bg-slate-800/80 border border-white/10 pl-9 pr-3 py-2.5 text-white focus:outline-none focus:border-cyan-400" />
        </label>
        {error && <p className="rounded-lg bg-rose-500/15 border border-rose-500/40 px-3 py-2 text-rose-200 text-sm">{error}</p>}
        {createdIdea && (
          <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/40 px-3 py-2 text-emerald-100 text-sm flex flex-wrap items-center justify-between gap-2">
            <span>Neue Themenidee angelegt: <strong>{createdIdea.title}</strong> (inkl. damaliger Links in den Notizen).</span>
            <Link to={`/admin/studio/folge/${createdIdea.id}`} className="text-cyan-300 hover:underline font-medium">
              Direkt öffnen
            </Link>
          </div>
        )}
        {loading ? (
          <div className="flex justify-center py-16"><Loader2 className="h-10 w-10 animate-spin text-cyan-400" /></div>
        ) : q.trim() ? (
          <div className="space-y-4">
            <p className="text-sm text-slate-400">
              {hits.length === 0 && unpublishedLinkHits.length === 0
                ? 'Keine Treffer.'
                : `${hits.length} ${hits.length === 1 ? 'Folge' : 'Folgen'}${unpublishedLinkHits.length ? ` + ${unpublishedLinkHits.length} geplante Links` : ''} gefunden`}
            </p>
            {hits.map(h => {
              const epLinks = h.episode.links ?? [];
              const matchedUrls = new Set(h.matchedLinks.map(l => l.url));
              const orderedLinks = [
                ...h.matchedLinks,
                ...epLinks.filter(l => !matchedUrls.has(l.url)),
              ];
              return (
                <article key={h.episode.id} className="rounded-xl border border-white/10 bg-slate-900/60 p-4 space-y-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <a href={`/episode/${h.episode.number}`} target="_blank" rel="noopener noreferrer" className="font-medium hover:text-cyan-300">
                      <span className="text-slate-500 mr-2">#{h.episode.number}</span>{h.episode.title}
                    </a>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs text-slate-400">{h.count}× · {h.episode.date.split('-').reverse().join('.')}</span>
                      <button
                        type="button"
                        disabled={creatingFor === h.episode.id}
                        onClick={() => handleCreateFollowUp(h.episode)}
                        className="inline-flex items-center gap-1 rounded-lg border border-cyan-400/40 bg-cyan-400/10 px-2.5 py-1 text-xs text-cyan-200 hover:bg-cyan-400/20 disabled:opacity-50">
                        <Lightbulb className="h-3.5 w-3.5" /> Neue Idee daraus
                      </button>
                    </div>
                  </div>
                  <ul className="space-y-1">
                    {h.snippets.map((s, i) => <li key={i} className="text-sm text-slate-300">{s}</li>)}
                  </ul>
                  {orderedLinks.length > 0 && (
                    <div className="rounded-lg border border-white/10 bg-slate-950/50 p-3 space-y-1.5" data-testid={`episode-links-${h.episode.number}`}>
                      <p className="text-xs uppercase tracking-wide text-slate-400 flex items-center gap-1.5">
                        <LinkIcon className="h-3.5 w-3.5 text-cyan-400" />
                        Angehängte Links dieser Folge ({orderedLinks.length})
                      </p>
                      <ul className="space-y-1">
                        {orderedLinks.map(l => {
                          const directHit = matchedUrls.has(l.url);
                          return (
                            <li key={l.url} className="text-sm flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                              <a
                                href={l.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className={`inline-flex items-center gap-1 hover:underline ${directHit ? 'text-cyan-300 font-medium' : 'text-slate-200'}`}>
                                <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                                {l.title}
                              </a>
                              {directHit && (
                                <span className="rounded-full bg-cyan-400/15 border border-cyan-400/40 px-2 py-0.2 text-[11px] text-cyan-200">
                                  Treffer im Link
                                </span>
                              )}
                              {l.description && <span className="text-xs text-slate-400">— {l.description}</span>}
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}
                </article>
              );
            })}

            {unpublishedLinkHits.length > 0 && (
              <section className="rounded-xl border border-white/10 bg-slate-900/60 p-4 space-y-2">
                <p className="text-xs uppercase tracking-wide text-slate-400">
                  Treffer in Links aus geplanten Themen & Ideen
                </p>
                <ul className="space-y-1.5">
                  {unpublishedLinkHits.map(l => (
                    <li key={`${l.topicId ?? 't'}-${l.url}`} className="text-sm flex flex-wrap items-baseline justify-between gap-2">
                      <div>
                        <a href={l.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-cyan-300 hover:underline font-medium">
                          <ExternalLink className="h-3.5 w-3.5" /> {l.title}
                        </a>
                        {l.description && <span className="ml-2 text-xs text-slate-400">— {l.description}</span>}
                      </div>
                      {l.topicId ? (
                        <Link to={`/admin/studio/folge/${l.topicId}`} className="text-xs text-slate-400 hover:text-white">
                          {l.episodeNumber !== null ? `#${l.episodeNumber} ` : ''}{l.contextTitle}
                        </Link>
                      ) : (
                        <span className="text-xs text-slate-400">{l.contextTitle}</span>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        ) : null}
      </main>
    </div>
  );
}
