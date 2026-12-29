import { useEffect, useState } from 'react';
import { Search, X, Loader as Loader2, ArrowLeft } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import EpisodeListCard from '../components/EpisodeListCard';
import HeroBackground from '../components/HeroBackground';
import HeroTitle from '../components/HeroTitle';
import SEO from '../components/SEO';
import StructuredData from '../components/StructuredData';
import { PodcastEpisode } from '../types';
import { searchEpisodes } from '../lib/episodesService';
import { EPISODES_META } from '../../shared/seo';
import { useDebounce } from '../hooks/useDebounce';

export default function EpisodesPage() {
  const [episodes, setEpisodes] = useState<PodcastEpisode[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const debouncedSearchTerm = useDebounce(searchTerm, 300);
  // Nur wer über das Admin-Dashboard kommt, sieht den Zurück-Knopf
  const fromAdmin = (useLocation().state as { fromAdmin?: boolean } | null)?.fromAdmin === true;

  useEffect(() => {
    const fetchEpisodes = async () => {
      try {
        setLoading(true);
        setError(null);
        const data = await searchEpisodes(debouncedSearchTerm);
        setEpisodes(data);
      } catch (err) {
        console.error('Failed to fetch episodes:', err);
        setError('Fehler beim Laden der Folgen. Bitte versuche es später erneut.');
      } finally {
        setLoading(false);
      }
    };

    fetchEpisodes();
  }, [debouncedSearchTerm]);

  const handleClearSearch = () => {
    setSearchTerm('');
  };

  return (
    <>
      <SEO title={EPISODES_META.title} description={EPISODES_META.description} />
      <StructuredData type="website" />
      <div className="relative min-h-screen bg-page-bg text-white">
        <HeroBackground className="absolute inset-x-0 top-0 h-[36rem]" />

      <div className="relative mx-auto w-full max-w-7xl px-6 md:px-8 pt-32 pb-20">
        {fromAdmin && (
          <Link
            to="/admin"
            className="mb-6 inline-flex items-center gap-2 rounded-lg border border-white/15 px-4 py-2 text-sm text-slate-200 hover:border-cyan-400/50 hover:text-cyan-300 transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            Zurück zum Dashboard
          </Link>
        )}
        <div className="mb-12 text-center">
          <HeroTitle
            title="Alle Folgen des KI-Podcasts Zukunft ist relativ"
            lines={['ALLE FOLGEN']}
            narrowLines={['ALLE', 'FOLGEN']}
            maxSize={64}
            className="mb-4"
          />
          <p className="text-lg text-slate-300 max-w-2xl mx-auto">
            Entdecke alle Folgen von "Zukunft ist relativ" – sortiert nach Veröffentlichungsdatum
          </p>
        </div>

        <div className="mb-8 max-w-2xl mx-auto">
          <div className="relative">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-slate-400" />
            <input
              type="text"
              placeholder="Folgen durchsuchen..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-slate-900/60 backdrop-blur-sm pl-12 pr-12 py-4 text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-500/50 focus:border-cyan-500/50 transition-all"
            />
            {searchTerm && (
              <button
                onClick={handleClearSearch}
                className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white transition-colors"
                aria-label="Suche löschen"
              >
                <X className="h-5 w-5" />
              </button>
            )}
          </div>

          {searchTerm && (
            <p className="mt-3 text-sm text-slate-400">
              {loading ? 'Suche...' : `${episodes.length} ${episodes.length === 1 ? 'Folge' : 'Folgen'} gefunden`}
            </p>
          )}
        </div>

        {loading ? (
          <div className="flex flex-col items-center justify-center py-20">
            <Loader2 className="h-12 w-12 text-cyan-400 animate-spin mb-4" />
            <p className="text-slate-400">Folgen werden geladen...</p>
          </div>
        ) : error ? (
          <div className="flex flex-col items-center justify-center py-20">
            <div className="text-center max-w-md">
              <p className="text-red-400 mb-4">{error}</p>
              <button
                onClick={() => window.location.reload()}
                className="px-6 py-3 rounded-lg bg-cyan-500 text-slate-900 font-medium hover:bg-cyan-400 transition-colors"
              >
                Erneut versuchen
              </button>
            </div>
          </div>
        ) : episodes.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20">
            <div className="text-center max-w-md">
              <Search className="h-16 w-16 text-slate-600 mx-auto mb-4" />
              <h3 className="text-xl font-semibold text-white mb-2">Keine Folgen gefunden</h3>
              <p className="text-slate-400">
                {searchTerm
                  ? `Keine Ergebnisse für "${searchTerm}". Versuche es mit anderen Suchbegriffen.`
                  : 'Es sind noch keine Folgen verfügbar.'}
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {episodes.map((episode) => (
              <EpisodeListCard key={episode.id} episode={episode} />
            ))}
          </div>
        )}
      </div>
    </div>
    </>
  );
}
