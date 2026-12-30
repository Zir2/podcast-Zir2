import { useEffect, useState } from 'react';
import { useParams, Link, useLocation } from 'react-router-dom';
import { ArrowLeft, Clock, Calendar, ExternalLink, Loader2 } from 'lucide-react';
import { EpisodeDetail } from '../types';
import { getEpisodeByNumber } from '../lib/episodesService';
import { SITE_URL, episodeDescription, episodeTitle } from '../../shared/seo';
import { coverUrl } from '../lib/covers';
import ShareButton from '../components/ShareButton';
import AudioPlayer from '../components/AudioPlayer';
import PlatformLinks from '../components/PlatformLinks';
import HeroBackground from '../components/HeroBackground';
import HeroTitle from '../components/HeroTitle';
import SpotlightCard from '../components/SpotlightCard';
import TiltedCard from '../components/TiltedCard';
import SEO from '../components/SEO';
import StructuredData from '../components/StructuredData';

const BACKGROUND = 'absolute inset-x-0 top-0 h-[40rem]';

/** Abschnitt als Spotlight-Card in den Farben der Seite. */
function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <SpotlightCard
      className="mb-8"
      spotlightColor="rgb(var(--akzent-400))"
      intensity={0.12}
      spotlightSize={360}
      borderGlow={0.8}
      flare={false}
      style={
        {
          padding: 'clamp(1.25rem, 4vw, 2rem)',
          borderRadius: '1rem',
          '--spotlight-card-surface': 'rgb(var(--karte) / 0.7)',
          '--spotlight-card-border': 'rgb(255 255 255 / 0.1)',
        } as React.CSSProperties
      }
    >
      <h2 className="mb-5 text-xl sm:text-2xl font-semibold text-white">{title}</h2>
      {children}
    </SpotlightCard>
  );
}

export default function EpisodeDetailPage() {
  const { episodeNumber } = useParams<{ episodeNumber: string }>();
  // Nur wer über das Admin-Dashboard kommt, sieht den Knopf zurück zum Dashboard
  const navState = useLocation().state as { fromAdmin?: boolean } | null;
  const fromAdmin = navState?.fromAdmin === true;
  const [episode, setEpisode] = useState<EpisodeDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchEpisode = async () => {
      if (!episodeNumber) return;

      try {
        setLoading(true);
        setError(null);
        const data = await getEpisodeByNumber(parseInt(episodeNumber));
        if (!data) {
          setError('Folge nicht gefunden');
        } else {
          setEpisode(data);
        }
      } catch (err) {
        console.error('Failed to fetch episode:', err);
        setError('Fehler beim Laden der Folge. Bitte versuche es später erneut.');
      } finally {
        setLoading(false);
      }
    };

    fetchEpisode();
  }, [episodeNumber]);

  if (loading) {
    return (
      <div className="relative min-h-screen bg-page-bg text-white">
        <HeroBackground className={BACKGROUND} />
        <div className="relative flex flex-col items-center justify-center min-h-screen">
          <Loader2 className="h-12 w-12 text-cyan-400 animate-spin mb-4" />
          <p className="text-slate-400">Folge wird geladen...</p>
        </div>
      </div>
    );
  }

  if (error || !episode) {
    return (
      <>
        <SEO title="Folge nicht gefunden | Zukunft ist relativ" noindex />
      <div className="relative min-h-screen bg-page-bg text-white">
        <HeroBackground className={BACKGROUND} />
        <div className="relative flex flex-col items-center justify-center min-h-screen">
          <div className="text-center max-w-md">
            <p className="text-red-400 mb-4">{error || 'Folge nicht gefunden'}</p>
            <Link
              to="/episoden"
              state={navState}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-cyan-500 text-slate-900 font-medium hover:bg-cyan-400 transition-colors"
            >
              <ArrowLeft className="h-4 w-4" />
              Zurück zu allen Folgen
            </Link>
          </div>
        </div>
      </div>
      </>
    );
  }

  return (
    <>
      <SEO
        title={episodeTitle(episode.title, episode.episode)}
        description={episodeDescription(episode.description)}
        ogImage={`${SITE_URL}${coverUrl(episode.episode, 1200)}`}
        ogType="article"
        publishedTime={episode.publishedAt}
      />
      <StructuredData type="episode" episode={episode} />

      <div className="relative min-h-screen bg-page-bg text-white">
        <HeroBackground className={BACKGROUND} />

        <div className="relative mx-auto w-full max-w-5xl px-6 md:px-8 pt-32 pb-20">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3 mb-8">
            <Link
              to="/episoden"
              state={navState}
              className="inline-flex items-center gap-2 text-cyan-400 hover:text-cyan-300 transition-colors"
            >
              <ArrowLeft className="h-4 w-4" />
              Zurück zu allen Folgen
            </Link>
            {fromAdmin && (
              <Link
                to="/admin"
                className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-4 py-2 text-sm text-slate-200 hover:border-cyan-400/50 hover:text-cyan-300 transition-colors"
              >
                <ArrowLeft className="h-4 w-4" />
                Zurück zum Dashboard
              </Link>
            )}
          </div>

          <HeroTitle
            as="div"
            title={`Folge ${episode.episode}`}
            lines={[`FOLGE ${episode.episode}`]}
            maxSize={56}
            className="mb-6"
          />

          <div className="mb-8">
            <TiltedCard
              imageSrc={coverUrl(episode.episode, 640)}
              altText={`Cover-Bild: ${episode.title}`}
              containerHeight="min(20rem, calc(100vw - 3rem))"
              imageHeight="min(20rem, calc(100vw - 3rem))"
              imageWidth="min(20rem, calc(100vw - 3rem))"
              radius={16}
              glareColor="#82f9c5"
              showTooltip={false}
            />
          </div>

          <div className="text-center mb-8">
            <h1 className="mx-auto max-w-3xl text-2xl sm:text-3xl md:text-4xl font-semibold tracking-tight leading-tight text-white mb-5">
              {episode.title}
            </h1>

            <div className="flex flex-wrap items-center justify-center gap-3 text-sm text-slate-300">
              <span className="marke-rahmen inline-flex items-center gap-2 rounded-full border border-white/10 px-4 py-1.5 [border-top-width:1px]">
                <Clock className="marke-zeichen h-4 w-4 text-cyan-300" />
                {episode.durationMinutes} Min
              </span>
              <span className="marke-rahmen inline-flex items-center gap-2 rounded-full border border-white/10 px-4 py-1.5 [border-top-width:1px]">
                <Calendar className="marke-zeichen h-4 w-4 text-cyan-300" />
                {episode.publishedDate}
              </span>
              <ShareButton episode={episode.episode} title={episode.title} className="!rounded-full" />
            </div>
          </div>

          <div className="mb-12">
            <AudioPlayer
              audioUrl={episode.audioUrl}
              title={episode.title}
              episode={episode.episode}
            />
          </div>

          <div className="mb-12">
            <h2 className="mb-5 text-center text-xl sm:text-2xl font-semibold text-white">Jetzt anhören</h2>
            <PlatformLinks />
          </div>

          <Panel title="Über diese Folge">
            <p className="text-slate-300 leading-relaxed whitespace-pre-line">{episode.description}</p>
          </Panel>

          {episode.links && episode.links.length > 0 && (
            <Panel title="Weiterführende Links">
              <div className="space-y-4">
                {episode.links.map((link) => (
                  <a
                    key={link.id}
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group flex items-start gap-3 p-4 rounded-xl border border-white/10 bg-white/[0.02] hover:bg-white/[0.04] hover:border-cyan-400/50 transition-all"
                  >
                    <ExternalLink className="h-5 w-5 marke-zeichen text-cyan-300 flex-shrink-0 mt-0.5" />
                    <div className="flex-1 min-w-0">
                      <div className="font-medium text-white group-hover:text-cyan-300 transition-colors">
                        {link.title}
                      </div>
                      {link.description && (
                        <div className="text-sm text-slate-400 mt-1">
                          {link.description}
                        </div>
                      )}
                    </div>
                  </a>
                ))}
              </div>
            </Panel>
          )}

          {episode.transcription && (
            <Panel title="Transkript">
              <div className="text-slate-300 leading-relaxed whitespace-pre-line">
                {episode.transcription.transcription_text}
              </div>
            </Panel>
          )}
        </div>
      </div>
    </>
  );
}
