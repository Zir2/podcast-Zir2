import { supabase } from './supabase';
import { PodcastEpisode, EpisodeDetail, EpisodeLink } from '../types';

export async function getAllEpisodes(): Promise<PodcastEpisode[]> {
  const { data, error } = await supabase
    .from('episodes')
    .select('*')
    .eq('is_preview', false)
    .order('published_date', { ascending: false });

  if (error) {
    console.error('Error fetching episodes:', error);
    throw error;
  }

  return (data || []).map(episode => ({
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
    episodeUrl: episode.episode_url
  }));
}

export async function searchEpisodes(searchTerm: string): Promise<PodcastEpisode[]> {
  if (!searchTerm.trim()) {
    return getAllEpisodes();
  }

  // Zeichen entfernen, die in PostgREST-Filtern eine Bedeutung haben (Komma, Klammern,
  // Platzhalter), damit der Suchbegriff den Filter nicht verändern kann.
  const safeTerm = searchTerm.replace(/[,()%*\\"':]/g, ' ').trim().slice(0, 100);
  if (!safeTerm) {
    return getAllEpisodes();
  }

  const { data, error } = await supabase
    .from('episodes')
    .select('*')
    .eq('is_preview', false)
    .or(`title.ilike.%${safeTerm}%,description.ilike.%${safeTerm}%`)
    .order('published_date', { ascending: false });

  if (error) {
    console.error('Error searching episodes:', error);
    throw error;
  }

  return (data || []).map(episode => ({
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
    episodeUrl: episode.episode_url
  }));
}

export async function getLatestEpisode(): Promise<PodcastEpisode | null> {
  const { data, error } = await supabase
    .from('episodes')
    .select('*')
    .eq('is_preview', false)
    .order('published_date', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    console.error('Error fetching latest episode:', error);
    throw error;
  }

  if (!data) {
    return null;
  }

  // Nur zählen, nicht den ganzen Text laden: zeigt, ob ein Transkript existiert.
  const { count: transcriptCount, error: transcriptError } = await supabase
    .from('episode_transcriptions')
    .select('id', { count: 'exact', head: true })
    .eq('episode_id', data.id);

  if (transcriptError) {
    console.error('Error checking transcription:', transcriptError);
  }

  return {
    id: data.id,
    title: data.title,
    episode: data.episode,
    duration: data.duration,
    durationMinutes: data.duration_minutes,
    description: data.description,
    publishedDate: new Date(data.published_date).toLocaleDateString('de-DE', {
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    }),
    audioUrl: data.audio_url,
    coverImage: data.cover_image,
    episodeUrl: data.episode_url,
    hasTranscript: (transcriptCount ?? 0) > 0
  };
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
  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
  const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

  const apiUrl = `${supabaseUrl}/functions/v1/sync-rss-feed`;

  const headers = {
    'Authorization': `Bearer ${supabaseAnonKey}`,
    'Content-Type': 'application/json',
  };

  const response = await fetch(apiUrl, {
    method: 'POST',
    headers,
  });

  if (!response.ok) {
    throw new Error(`Sync failed: ${response.statusText}`);
  }

  const result = await response.json();
  return result;
}

export async function getEpisodeByNumber(episodeNumber: number): Promise<EpisodeDetail | null> {
  const { data: episodeData, error: episodeError } = await supabase
    .from('episodes')
    .select('*')
    .eq('episode', episodeNumber)
    .eq('is_preview', false)
    .maybeSingle();

  if (episodeError) {
    console.error('Error fetching episode:', episodeError);
    throw episodeError;
  }

  if (!episodeData) {
    return null;
  }

  const { data: transcriptionData } = await supabase
    .from('episode_transcriptions')
    .select('*')
    .eq('episode_id', episodeData.id)
    .maybeSingle();

  const { data: linksData } = await supabase
    .from('episode_links')
    .select('*')
    .eq('episode_id', episodeData.id)
    .order('display_order', { ascending: true });

  return {
    id: episodeData.id,
    title: episodeData.title,
    episode: episodeData.episode,
    duration: episodeData.duration,
    durationMinutes: episodeData.duration_minutes,
    description: episodeData.description,
    publishedDate: new Date(episodeData.published_date).toLocaleDateString('de-DE', {
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    }),
    audioUrl: episodeData.audio_url,
    coverImage: episodeData.cover_image,
    episodeUrl: episodeData.episode_url,
    transcription: transcriptionData || undefined,
    links: linksData || []
  };
}

/**
 * Supabase meldet bei fehlender Berechtigung (RLS) für UPDATE keinen Fehler,
 * sondern ändert einfach 0 Zeilen. Deshalb lassen wir uns die geänderten
 * Zeilen zurückgeben und prüfen, ob wirklich etwas gespeichert wurde.
 */
export const NO_PERMISSION_MESSAGE =
  'Nicht gespeichert: keine Schreibrechte. Bitte mit einem Admin-Konto anmelden (im Test-Modus ohne Login geht Speichern nicht).';

function describeError(error: { code?: string; message?: string }): Error {
  // 42501 = Zugriff verweigert durch Zeilen-Sicherheitsregel (RLS)
  if (error.code === '42501' || /row-level security/i.test(error.message ?? '')) {
    return new Error(NO_PERMISSION_MESSAGE);
  }
  return new Error(error.message || 'Unbekannter Fehler');
}

export async function saveTranscription(episodeId: string, transcriptionText: string): Promise<void> {
  const { data: existing } = await supabase
    .from('episode_transcriptions')
    .select('id')
    .eq('episode_id', episodeId)
    .maybeSingle();

  const { data, error } = existing
    ? await supabase
        .from('episode_transcriptions')
        .update({
          transcription_text: transcriptionText,
          updated_at: new Date().toISOString()
        })
        .eq('episode_id', episodeId)
        .select('id')
    : await supabase
        .from('episode_transcriptions')
        .insert({
          episode_id: episodeId,
          transcription_text: transcriptionText
        })
        .select('id');

  if (error) throw describeError(error);
  if (!data || data.length === 0) throw new Error(NO_PERMISSION_MESSAGE);
}

export async function saveEpisodeLink(link: Omit<EpisodeLink, 'id' | 'created_at'>): Promise<void> {
  await saveEpisodeLinks([link]);
}

/** Speichert mehrere Links auf einmal (alles oder nichts). */
export async function saveEpisodeLinks(links: Omit<EpisodeLink, 'id' | 'created_at'>[]): Promise<void> {
  if (links.length === 0) return;
  const { data, error } = await supabase
    .from('episode_links')
    .insert(links)
    .select('id');

  if (error) throw describeError(error);
  if (!data || data.length === 0) throw new Error(NO_PERMISSION_MESSAGE);
}

export async function updateEpisodeLink(linkId: string, updates: Partial<EpisodeLink>): Promise<void> {
  const { error } = await supabase
    .from('episode_links')
    .update(updates)
    .eq('id', linkId);

  if (error) throw error;
}

export async function deleteEpisodeLink(linkId: string): Promise<void> {
  const { error } = await supabase
    .from('episode_links')
    .delete()
    .eq('id', linkId);

  if (error) throw error;
}
