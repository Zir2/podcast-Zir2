import { Play, Clock } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { PodcastEpisode } from '../types';
import { coverUrl } from '../lib/covers';
import ShareButton from './ShareButton';

export default function EpisodeListCard({ episode }: { episode: PodcastEpisode }) {
  // Herkunft (z. B. "vom Admin-Dashboard") an die Folgenseite weitergeben
  const location = useLocation();

  return (
    <div
      className="group relative rounded-2xl border border-white/10 bg-slate-900/40 backdrop-blur-sm p-5 transition-all duration-300 hover:border-cyan-500/30 hover:bg-slate-900/60 hover:shadow-lg hover:shadow-cyan-500/10 cursor-pointer">
      <div className="flex gap-4">
        <div className="relative flex-shrink-0">
          <img
            src={coverUrl(episode.episode, 192)}
            loading="lazy"
            decoding="async"
            width={96}
            height={96}
            alt={`Cover-Bild: ${episode.title} - Folge ${episode.episode}`}
            className="h-24 w-24 rounded-lg object-cover ring-1 ring-white/10 transition-transform duration-300 group-hover:scale-105"
          />
          <div
            className="absolute inset-0 flex items-center justify-center rounded-lg bg-black/40 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
            aria-hidden="true"
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-cyan-500 text-slate-900 shadow-lg">
              <Play className="h-5 w-5 fill-current" />
            </div>
          </div>
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-3 mb-2">
            <h2 className="text-lg font-semibold text-white group-hover:text-cyan-300 transition-colors line-clamp-2">
              {/* after:inset-0 macht die ganze Karte zum Link */}
              <Link
                to={`/episode/${episode.episode}`}
                state={location.state}
                className="after:absolute after:inset-0 after:rounded-2xl focus:outline-none focus-visible:after:ring-2 focus-visible:after:ring-cyan-400"
              >
                {episode.title}
              </Link>
            </h2>
          </div>

          <div className="flex items-center gap-3 text-sm text-slate-400 mb-3">
            <span className="flex items-center gap-1">
              Folge {episode.episode}
            </span>
            <span>•</span>
            <span className="flex items-center gap-1">
              <Clock className="h-3.5 w-3.5" />
              {episode.durationMinutes} Min
            </span>
            <span>•</span>
            <span>{episode.publishedDate}</span>
          </div>

          <p className="text-sm text-slate-300/80 line-clamp-2 leading-relaxed">
            {episode.description}
          </p>

          {/* z-10: liegt ueber dem Link, der die ganze Karte abdeckt */}
          <div className="mt-3 flex justify-end">
            <ShareButton episode={episode.episode} title={episode.title} className="relative z-10" />
          </div>
        </div>
      </div>
    </div>
  );
}
