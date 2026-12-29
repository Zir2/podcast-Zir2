import { eq, sql } from 'drizzle-orm';
import { dbError, type Db } from './db.ts';
import { episodes as episodesTable, rss_sync_log } from './schema.ts';

// Portiert aus supabase/functions/sync-rss-feed. Parsing und Feldzuordnung
// sind absichtlich unveraendert, damit die Episoden genauso aussehen wie bisher.

export const RSS_FEED_URL = 'https://anchor.fm/s/10b01ce38/podcast/rss';
const FALLBACK_COVER =
  'https://images.unsplash.com/photo-1520975916090-3105956dac38?q=80&w=600&auto=format&fit=crop';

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

interface RSSItem {
  guid: string;
  title: string;
  description: string;
  pubDate: string;
  enclosureUrl: string;
  duration: string;
  coverImage?: string;
  episodeUrl?: string;
}

export class SyncAlreadyRunningError extends Error {
  constructor() {
    super('Es laeuft bereits ein Sync.');
  }
}

export async function syncRssFeed(db: Db, feedUrl: string = RSS_FEED_URL): Promise<SyncResult> {
  // Eigene Verbindung fuer den Lock: Advisory Locks haengen an der Session.
  const lockConn = await db.$client.reserve();
  try {
    const [{ locked }] = await lockConn<{ locked: boolean }[]>`
      select pg_try_advisory_lock(hashtext('zir:rss-sync')) as locked
    `;
    if (!locked) throw new SyncAlreadyRunningError();
    try {
      return await runSync(db, feedUrl);
    } finally {
      await lockConn`select pg_advisory_unlock(hashtext('zir:rss-sync'))`;
    }
  } finally {
    lockConn.release();
  }
}

async function runSync(db: Db, feedUrl: string): Promise<SyncResult> {
  const [log] = await db
    .insert(rss_sync_log)
    .values({ started_at: sql`now()`, status: 'running' })
    .returning({ id: rss_sync_log.id });

  try {
    const response = await fetch(feedUrl, { signal: AbortSignal.timeout(30_000) });
    if (!response.ok) {
      throw new Error(`Failed to fetch RSS feed: ${response.status} ${response.statusText}`);
    }
    const episodes = parseRSSFeed(await response.text());

    const details = { episodesAdded: 0, episodesUpdated: 0, episodesTotal: episodes.length, errors: [] as string[] };

    for (const episode of episodes) {
      try {
        const data = {
          guid: episode.guid,
          title: episode.title,
          description: episode.description,
          audio_url: episode.enclosureUrl,
          published_date: new Date(episode.pubDate).toISOString(),
          duration: episode.duration,
          duration_minutes: parseDurationToMinutes(episode.duration),
          cover_image: episode.coverImage || FALLBACK_COVER,
          episode: extractEpisodeNumber(episode.title),
          episode_url: episode.episodeUrl || null,
          rss_imported_at: new Date().toISOString(),
          is_preview: false,
        };

        const [existing] = await db
          .select({ id: episodesTable.id })
          .from(episodesTable)
          .where(eq(episodesTable.guid, episode.guid));
        if (existing) {
          await db.update(episodesTable).set(data).where(eq(episodesTable.id, existing.id));
          details.episodesUpdated++;
        } else {
          await db.insert(episodesTable).values(data);
          details.episodesAdded++;
        }
      } catch (error) {
        details.errors.push(`Error processing episode "${episode.title}": ${errorMessage(error)}`);
      }
    }

    const status =
      details.errors.length > 0 && details.episodesAdded === 0
        ? 'failed'
        : details.errors.length > 0
          ? 'partial'
          : 'success';

    await db
      .update(rss_sync_log)
      .set({
        completed_at: sql`now()`,
        status,
        episodes_added: details.episodesAdded,
        episodes_updated: details.episodesUpdated,
        episodes_total: details.episodesTotal,
        error_message: details.errors.length > 0 ? details.errors.join('; ') : null,
      })
      .where(eq(rss_sync_log.id, log.id));

    return {
      success: true,
      message: `Sync completed: ${details.episodesAdded} added, ${details.episodesUpdated} updated`,
      details,
    };
  } catch (error) {
    // Anders als die Edge Function: Der Log-Eintrag bleibt nicht auf "running" haengen.
    await db
      .update(rss_sync_log)
      .set({ completed_at: sql`now()`, status: 'failed', error_message: errorMessage(error) })
      .where(eq(rss_sync_log.id, log.id));
    throw error;
  }
}

function errorMessage(error: unknown): string {
  const cause = dbError(error);
  return cause instanceof Error ? cause.message : String(cause);
}

export function parseRSSFeed(xmlText: string): RSSItem[] {
  const items: RSSItem[] = [];

  for (const match of xmlText.matchAll(/<item[^>]*>([\s\S]*?)<\/item>/g)) {
    const itemXml = match[1];

    const guidMatch = itemXml.match(/<guid[^>]*>([^<]+)<\/guid>/);
    const titleMatch =
      itemXml.match(/<title><!\[CDATA\[([^\]]+)\]\]><\/title>/) || itemXml.match(/<title>([^<]+)<\/title>/);
    const descriptionMatch =
      itemXml.match(/<description><!\[CDATA\[([\s\S]*?)\]\]><\/description>/) ||
      itemXml.match(/<description>([\s\S]*?)<\/description>/);
    const pubDateMatch = itemXml.match(/<pubDate>([^<]+)<\/pubDate>/);
    const enclosureMatch = itemXml.match(/<enclosure[^>]*url="([^"]+)"/);
    const durationMatch = itemXml.match(/<itunes:duration>([^<]+)<\/itunes:duration>/);
    const imageMatch = itemXml.match(/<itunes:image[^>]*href="([^"]+)"/);
    const linkMatch = itemXml.match(/<link>([^<]+)<\/link>/);

    if (guidMatch && titleMatch && enclosureMatch) {
      items.push({
        guid: guidMatch[1],
        title: titleMatch[1],
        description: descriptionMatch ? htmlToText(descriptionMatch[1]) : '',
        pubDate: pubDateMatch ? pubDateMatch[1] : new Date().toISOString(),
        enclosureUrl: enclosureMatch[1],
        duration: durationMatch ? durationMatch[1] : '00:00',
        coverImage: imageMatch ? imageMatch[1] : undefined,
        episodeUrl: linkMatch ? linkMatch[1] : undefined,
      });
    }
  }

  return items;
}

// Reiner Text, aber mit den Absaetzen und Aufzaehlungen aus den Shownotes.
// Die Seite zeigt die Zeilenumbrueche mit "whitespace-pre-line" an.
function htmlToText(html: string): string {
  return html
    .replace(/\s+/g, ' ') // Umbrueche im Quelltext haben in HTML keine Bedeutung
    .replace(/<li[^>]*>\s*(<p[^>]*>)?/g, '\n• ')
    .replace(/(<\/p>)?\s*<\/li>/g, '')
    .replace(/<br\s*\/?>/g, '\n')
    .replace(/<\/(p|ul|ol|h[1-6]|div)>/g, '\n\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&') // zuletzt, sonst wird "&amp;lt;" doppelt aufgeloest
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function parseDurationToMinutes(duration: string): number {
  if (!duration || duration === '00:00') return 0;
  const parts = duration.split(':').map((p) => parseInt(p, 10));
  if (parts.length === 3) return parts[0] * 60 + parts[1] + Math.round(parts[2] / 60);
  if (parts.length === 2) return parts[0] + Math.round(parts[1] / 60);
  if (parts.length === 1) return Math.round(parts[0] / 60);
  return 0;
}

function extractEpisodeNumber(title: string): number {
  const match =
    title.match(/S\d+E(\d+)/i) || title.match(/Episode\s+(\d+)/i) || title.match(/Ep\.?\s*(\d+)/i) || title.match(/#(\d+)/);
  return match ? parseInt(match[1], 10) : 0;
}

// Taeglich um 06:00 UTC - wie der fruehere pg_cron-Job ('0 6 * * *').
export function scheduleDailySync(db: Db, log: (msg: string) => void = console.log): () => void {
  let timer: NodeJS.Timeout;

  const scheduleNext = () => {
    const now = new Date();
    const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 6, 0, 0));
    if (next <= now) next.setUTCDate(next.getUTCDate() + 1);
    timer = setTimeout(async () => {
      try {
        const result = await syncRssFeed(db);
        log(`RSS-Sync: ${result.message}`);
      } catch (error) {
        log(`RSS-Sync fehlgeschlagen: ${errorMessage(error)}`);
      }
      scheduleNext();
    }, next.getTime() - now.getTime());
  };

  scheduleNext();
  return () => clearTimeout(timer);
}
