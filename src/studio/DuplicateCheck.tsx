import { useEffect, useMemo, useState } from 'react';
import { useDebounce } from '../hooks/useDebounce';
import { ArchiveEpisode, loadArchive, similarEpisodes } from './archive';

/** Zeigt frühere Folgen, die dem Themenentwurf ähneln (Dopplungs-Check). */
export default function DuplicateCheck({ text, exclude }: { text: string; exclude: number | null }) {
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

  if (failed) return <p className="text-xs text-slate-500">Dopplungs-Check nicht verfügbar (Archiv nicht geladen).</p>;
  if (!episodes || t.trim().length < 8) return null;

  return (
    <div className="rounded-xl border border-white/10 bg-slate-800/40 p-3" data-testid="duplicate-check">
      <p className="text-xs uppercase tracking-wide text-slate-400 mb-1">Dopplungs-Check: ähnliche frühere Folgen</p>
      {similar.length === 0 ? (
        <p className="text-sm text-emerald-300">Keine ähnliche Folge gefunden.</p>
      ) : (
        <ul className="space-y-1">
          {similar.map(s => (
            <li key={s.episode.id} className="text-sm">
              <span className={s.score >= 0.25 ? 'text-amber-200' : 'text-slate-300'}>
                #{s.episode.number} {s.episode.title}
              </span>
              <span className="text-xs text-slate-500"> · Ähnlichkeit {Math.round(s.score * 100)} % · {s.shared.join(', ')}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
