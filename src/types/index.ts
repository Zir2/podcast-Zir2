export interface PodcastEpisode {
  id: string;
  title: string;
  episode: number;
  duration: string;
  durationMinutes: number;
  description: string;
  publishedDate: string;
  /** ISO-Datum fuer Suchmaschinen; publishedDate ist fuer Menschen. */
  publishedAt?: string;
  audioUrl: string;
  coverImage: string;
  episodeUrl?: string;
  hasTranscript?: boolean;
}

export interface PodcastHost {
  id: string;
  name: string;
  role: string;
  bio: string;
  image: string;
  email?: string;
}

export interface StoryChapter {
  moment: string;
  title: string;
  teaser: string;
  text: string;
  question: string;
  episodes: { number: number; title: string }[];
}

export interface PlatformLink {
  id: string;
  name: string;
  url: string;
  icon: string;
  description: string;
}

export interface NewsletterSubscription {
  id?: string;
  email: string;
  created_at?: string;
}

export interface EpisodeTranscription {
  id: string;
  episode_id: string;
  transcription_text: string;
  created_at: string;
  updated_at: string;
}

export interface EpisodeLink {
  id: string;
  episode_id: string;
  title: string;
  url: string;
  description: string;
  display_order: number;
  created_at: string;
}

export interface AdminUser {
  id: string;
  email: string;
  created_at: string;
  created_by?: string;
}

export interface EpisodeDetail extends PodcastEpisode {
  transcription?: EpisodeTranscription;
  links: EpisodeLink[];
}
