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
    audioUrl: episode.audio_url,
    coverImage: episode.cover_image,
    episodeUrl: episode.episode_url ?? undefined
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

export async function updateEpisodeLink(linkId: string, updates: Partial<EpisodeLink>): Promise<void> {
  await api(`/admin/episode-links/${linkId}`, { method: 'PATCH', body: updates });
}

export async function deleteEpisodeLink(linkId: string): Promise<void> {
  await api(`/admin/episode-links/${linkId}`, { method: 'DELETE' });
}
