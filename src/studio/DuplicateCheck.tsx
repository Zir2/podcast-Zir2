import { useEffect, useMemo, useState } from 'react';
import { ExternalLink, Plus } from 'lucide-react';
import { useDebounce } from '../hooks/useDebounce';
import { ArchiveEpisode, ArchiveLink, loadArchive, similarEpisodes } from './archive';
import { buttonClass, linkClass } from './ui/styles';

/** Zeigt frühere Folgen samt ihren damaligen Links, die dem Themenentwurf ähneln (Dopplungs-Check & Ideen-Brücke). */
export default function DuplicateCheck({
  text,
  exclude,
  onAdoptLinks,
}: {
  text: string;
  exclude: number | null;
  onAdoptLinks?: (episodeNumber: number, links: ArchiveLink[]) => void;
}) {
  const [episodes, setEpisodes] = useState<ArchiveEpisode[] | null>(null);
  const [failed, setFailed] = useState(false);
  const t = useDebounce(text, 400);

  useEffect(() => {
    loadArchive().then(setEpisodes).catch(() => setFailed(true));
  }, []);

  const similar = useMemo(
    () => (episodes ? similarEpisodes(t, episodes.filter(e => e.number !== exclude)) : []),
    [episodes, t, exclude],
  );

  if (failed) return <p className="text-xs text-studio-muted">Dopplungs-Check nicht verfügbar (Archiv nicht geladen).</p>;
  if (!episodes || t.trim().length < 8) return null;

  return (
    <div className="rounded-surface border border-studio-line bg-studio-field p-3" data-testid="duplicate-check">
      <p className="text-xs font-medium text-studio-muted mb-1">Dopplungs-Check & Links aus ähnlichen Folgen</p>
      {similar.length === 0 ? (
        <p className="text-sm text-studio-ok">Keine ähnliche Folge gefunden.</p>
      ) : (
        <ul className="space-y-2">
          {similar.map(s => {
            const links = s.episode.links ?? [];
            return (
              <li key={s.episode.id} className="text-sm space-y-1">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <span className={s.score >= 0.25 ? 'text-studio-wait' : 'text-studio-ink'}>
                      #{s.episode.number} {s.episode.title}
                    </span>
                    <span className="text-xs text-studio-muted"> · Ähnlichkeit {Math.round(s.score * 100)} % · {s.shared.join(', ')}</span>
                  </div>
                  {links.length > 0 && onAdoptLinks && (
                    <button
                      type="button"
                      onClick={() => onAdoptLinks(s.episode.number, links)}
                      className={buttonClass('secondary', '', 'sm')}>
                      <Plus className="h-3 w-3" /> Damalige Links übernehmen
                    </button>
                  )}
                </div>
                {links.length > 0 && (
                  <ul className="pl-3 border-l border-studio-line space-y-0.5">
                    {links.map(l => (
                      <li key={l.url} className="text-xs text-studio-ink flex flex-wrap items-baseline gap-1.5">
                        <a href={l.url} target="_blank" rel="noopener noreferrer" className={linkClass}>
                          <ExternalLink className="h-3 w-3 shrink-0" /> {l.title}
                        </a>
                        {l.description && <span className="text-studio-muted">— {l.description}</span>}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
