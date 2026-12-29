import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, Lightbulb, Link as LinkIcon, Search } from 'lucide-react';
import { useDebounce } from '../hooks/useDebounce';
import {
  ArchiveEpisode,
  ArchiveLink,
  collectArchiveLinks,
  loadArchive,
  matchesAllTerms,
  parseSearchTerms,
  searchArchive,
} from './archive';
import { createTopic, loadStudio } from './studioService';
import type { StudioTopic } from './types';
import { buttonClass, linkClass, fieldClass } from './ui/styles';
import { Page, PageHeader, Loading, Notice } from './ui';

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
      return matchesAllTerms(`${l.contextTitle} ${l.title} ${l.description} ${l.url}`, terms);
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
    <Page>
        <PageHeader title="Archiv" description={<>
          Durchsucht Titel, Beschreibung, Transkript und angehängte Links aller {episodes.length} Folgen
            ({withTranscript} mit Transkript, {totalEpisodeLinks} gespeicherte Folgen-Links).
            Mehrere Wörter müssen alle vorkommen; "in Anführungszeichen" sucht die genaue Wortfolge.
        </>} />
        <label className="relative block">
          <Search className="absolute left-3 top-3 h-4 w-4 text-studio-muted" />
          <input autoFocus value={query} onChange={e => setQuery(e.target.value)} placeholder='z. B. Robotaxi, Domainname oder "Made in Germany"'
            className={`${fieldClass} pl-9`} />
        </label>
        {error && <Notice kind="error">{error}</Notice>}
        {createdIdea && (
          <Notice kind="success"><div className="flex flex-wrap items-center justify-between gap-3">
            <span>Neue Themenidee angelegt: <strong>{createdIdea.title}</strong> (inkl. damaliger Links in den Notizen).</span>
            <Link to={`/admin/studio/folge/${createdIdea.id}`} className="text-studio-accent hover:underline font-medium">
              Direkt öffnen
            </Link>
          </div></Notice>
        )}
        {!loading && !q.trim() && episodes.length > 0 && (
          <section className="rounded-surface border border-studio-line bg-studio-panel p-3 md:p-5">
            <h2 className="px-2 text-base font-semibold">Die neuesten Folgen</h2>
            <ul className="mt-2 divide-y divide-studio-line">
              {[...episodes].sort((a, b) => b.number - a.number).slice(0, 10).map(e => (
                <li key={e.id}>
                  <a href={`/episode/${e.number}`} target="_blank" rel="noopener noreferrer" className="flex min-h-[44px] items-center gap-3 rounded-control px-2 py-2 text-sm hover:bg-studio-field">
                    <span className="w-9 shrink-0 tabular-nums text-studio-muted">#{e.number}</span>
                    <span className="min-w-0 flex-1">{e.title.replace(/^#\d+\s*/, '')}</span>
                    <span className="hidden shrink-0 tabular-nums text-studio-muted sm:block">{e.date.split('-').reverse().join('.')}</span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}
        {loading ? (
          <Loading />
        ) : q.trim() ? (
          <div className="space-y-4">
            <p className="text-sm text-studio-muted">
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
                <article key={h.episode.id} className="rounded-surface border border-studio-line bg-studio-panel p-4 space-y-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <a href={`/episode/${h.episode.number}`} target="_blank" rel="noopener noreferrer" className="font-medium hover:text-studio-accent">
                      <span className="text-studio-muted mr-2">#{h.episode.number}</span>{h.episode.title}
                    </a>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs text-studio-muted">{h.count}× · {h.episode.date.split('-').reverse().join('.')}</span>
                      <button
                        type="button"
                        disabled={creatingFor === h.episode.id}
                        onClick={() => handleCreateFollowUp(h.episode)}
                        className={buttonClass('secondary', '', 'sm')}>
                        <Lightbulb className="h-3.5 w-3.5" /> Neue Idee daraus
                      </button>
                    </div>
                  </div>
                  <ul className="space-y-1">
                    {h.snippets.map((s, i) => <li key={i} className="text-sm text-studio-ink">{s}</li>)}
                  </ul>
                  {orderedLinks.length > 0 && (
                    <div className="rounded-control border border-studio-line bg-studio-page p-3 space-y-1.5" data-testid={`episode-links-${h.episode.number}`}>
                      <p className="text-xs font-medium text-studio-muted flex items-center gap-1.5">
                        <LinkIcon className="h-3.5 w-3.5 text-studio-accent" />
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
                                className={`inline-flex items-center gap-1 hover:underline ${directHit ? 'text-studio-accent font-medium' : 'text-studio-ink'}`}>
                                <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                                {l.title}
                              </a>
                              {directHit && (
                                <span className="rounded-full bg-studio-accent/10 border border-studio-accent/40 px-2 py-0.2 text-xs text-studio-accent">
                                  Treffer im Link
                                </span>
                              )}
                              {l.description && <span className="text-xs text-studio-muted">— {l.description}</span>}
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
              <section className="rounded-surface border border-studio-line bg-studio-panel p-4 space-y-2">
                <p className="text-xs font-medium text-studio-muted">
                  Treffer in Links aus geplanten Themen & Ideen
                </p>
                <ul className="space-y-1.5">
                  {unpublishedLinkHits.map(l => (
                    <li key={`${l.topicId ?? 't'}-${l.url}`} className="text-sm flex flex-wrap items-baseline justify-between gap-2">
                      <div>
                        <a href={l.url} target="_blank" rel="noopener noreferrer" className={linkClass}>
                          <ExternalLink className="h-3.5 w-3.5" /> {l.title}
                        </a>
                        {l.description && <span className="ml-2 text-xs text-studio-muted">— {l.description}</span>}
                      </div>
                      {l.topicId ? (
                        <Link to={`/admin/studio/folge/${l.topicId}`} className="text-xs text-studio-muted hover:text-studio-ink">
                          {l.episodeNumber !== null ? `#${l.episodeNumber} ` : ''}{l.contextTitle}
                        </Link>
                      ) : (
                        <span className="text-xs text-studio-muted">{l.contextTitle}</span>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        ) : null}
      </Page>
  );
}
