import { api } from './api';

// Die Zaehlungen macht jetzt die Datenbank (vorher wurden Rohzeilen in den
// Browser geladen und bei 1000 abgeschnitten).

export interface AnalyticsStats {
  totalSessions: number;
  totalPageViews: number;
  totalEvents: number;
  uniqueSessions: number;
}

export interface PopularPage {
  page_path: string;
  view_count: number;
}

export interface EventSummary {
  event_type: string;
  event_count: number;
}

export interface RecentEvent {
  id: string;
  event_type: string;
  event_data: Record<string, unknown> | null;
  created_at: string;
}

const EMPTY_STATS: AnalyticsStats = { totalSessions: 0, totalPageViews: 0, totalEvents: 0, uniqueSessions: 0 };

export async function getAnalyticsStats(days: number = 7): Promise<AnalyticsStats> {
  try {
    return await api<AnalyticsStats>(`/admin/analytics/stats?days=${days}`);
  } catch (error) {
    console.error('Failed to fetch analytics stats:', error);
    return EMPTY_STATS;
  }
}

export async function getPopularPages(days: number = 7, limit: number = 10): Promise<PopularPage[]> {
  try {
    return await api<PopularPage[]>(`/admin/analytics/popular-pages?days=${days}&limit=${limit}`);
  } catch (error) {
    console.error('Failed to fetch popular pages:', error);
    return [];
  }
}

export async function getEventSummary(days: number = 7): Promise<EventSummary[]> {
  try {
    return await api<EventSummary[]>(`/admin/analytics/event-summary?days=${days}`);
  } catch (error) {
    console.error('Failed to fetch event summary:', error);
    return [];
  }
}

export async function getRecentEvents(limit: number = 20): Promise<RecentEvent[]> {
  try {
    return await api<RecentEvent[]>(`/admin/analytics/recent-events?limit=${limit}`);
  } catch (error) {
    console.error('Failed to fetch recent events:', error);
    return [];
  }
}
