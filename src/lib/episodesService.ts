import { api, ApiError } from './api';
import { PodcastEpisode, EpisodeDetail, EpisodeLink, EpisodeTranscription } from '../types';

// Zeile aus der Tabelle episodes, wie die API sie liefert
interface EpisodeRow {
  id: string;
  title: string;
  episode: number;
  duration: string;
  duration_minutes: number;
  description: string;
  published_date: string;
  audio_url: string;
  cover_image: string;
  episode_url: string | null;
  // nur bei /episodes/latest: gibt es ein Transkript?
  has_transcript?: boolean;
}

interface EpisodeDetailRow extends EpisodeRow {
  transcription: EpisodeTranscription | null;
  links: EpisodeLink[];
}

function toEpisode(episode: EpisodeRow): PodcastEpisode {
  return {
    id: episode.id,
    title: episode.title,
    episode: episode.episode,
    duration: episode.duration,
    durationMinutes: episode.duration_minutes,
    description: episode.description,
    publishedDate: new Date(episode.published_date).toLocaleDateString('de-DE', {
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    }),
    publishedAt: new Date(episode.published_date).toISOString(),
    audioUrl: episode.audio_url,
    coverImage: episode.cover_image,
    episodeUrl: episode.episode_url ?? undefined,
    hasTranscript: episode.has_transcript
  };
}

export async function getAllEpisodes(): Promise<PodcastEpisode[]> {
  const rows = await api<EpisodeRow[]>('/episodes');
  return rows.map(toEpisode);
}

export async function searchEpisodes(searchTerm: string): Promise<PodcastEpisode[]> {
  if (!searchTerm.trim()) {
    return getAllEpisodes();
  }
  const rows = await api<EpisodeRow[]>(`/episodes?search=${encodeURIComponent(searchTerm)}`);
  return rows.map(toEpisode);
}

export async function getLatestEpisode(): Promise<PodcastEpisode | null> {
  const row = await api<EpisodeRow | null>('/episodes/latest');
  return row ? toEpisode(row) : null;
}

export interface SyncResult {
  success: boolean;
  message: string;
  details: {
    episodesAdded: number;
    episodesUpdated: number;
    episodesTotal: number;
    errors: string[];
  };
}

export async function syncRSSFeed(): Promise<SyncResult> {
  return api<SyncResult>('/admin/rss-sync', { method: 'POST' });
}

export async function getEpisodeByNumber(episodeNumber: number): Promise<EpisodeDetail | null> {
  try {
    const row = await api<EpisodeDetailRow>(`/episodes/${episodeNumber}`);
    return {
      ...toEpisode(row),
      transcription: row.transcription ?? undefined,
      links: row.links
    };
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

export async function saveTranscription(episodeId: string, transcriptionText: string): Promise<void> {
  await api(`/admin/episodes/${episodeId}/transcription`, {
    method: 'PUT',
    body: { transcription_text: transcriptionText }
  });
}

export async function saveEpisodeLink(link: Omit<EpisodeLink, 'id' | 'created_at'>): Promise<void> {
  await api('/admin/episode-links', { method: 'POST', body: link });
}

/**
 * Speichert mehrere Links nacheinander. Bricht beim ersten Fehler ab und
 * meldet, wie viele schon gespeichert sind (kein Alles-oder-nichts mehr wie
 * unter Supabase - die API nimmt einen Link pro Anfrage).
 */
export async function saveEpisodeLinks(links: Omit<EpisodeLink, 'id' | 'created_at'>[]): Promise<void> {
  for (let i = 0; i < links.length; i++) {
    try {
      await saveEpisodeLink(links[i]);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      throw new Error(i > 0 ? `${msg} (${i} von ${links.length} Links waren schon gespeichert)` : msg);
    }
  }
}

export async function updateEpisodeLink(linkId: string, updates: Partial<EpisodeLink>): Promise<void> {
  await api(`/admin/episode-links/${linkId}`, { method: 'PATCH', body: updates });
}

export async function deleteEpisodeLink(linkId: string): Promise<void> {
  await api(`/admin/episode-links/${linkId}`, { method: 'DELETE' });
}
