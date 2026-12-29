import { useEffect, useState } from 'react';
import { Page, PageHeader, Loading, Tabs, EmptyState, Section } from '../studio/ui';
import {
  getAnalyticsStats,
  getPopularPages,
  getEventSummary,
  getRecentEvents,
  AnalyticsStats,
  PopularPage,
  EventSummary,
  RecentEvent,
} from '../lib/analyticsService';

export default function AdminAnalyticsPage() {
  const [timeRange, setTimeRange] = useState<7 | 30 | 90>(7);
  const [stats, setStats] = useState<AnalyticsStats | null>(null);
  const [popularPages, setPopularPages] = useState<PopularPage[]>([]);
  const [eventSummary, setEventSummary] = useState<EventSummary[]>([]);
  const [recentEvents, setRecentEvents] = useState<RecentEvent[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadAnalytics();
  }, [timeRange]);

  const loadAnalytics = async () => {
    setLoading(true);
    try {
      const [statsData, pagesData, eventsData, recentData] = await Promise.all([
        getAnalyticsStats(timeRange),
        getPopularPages(timeRange),
        getEventSummary(timeRange),
        getRecentEvents(20),
      ]);

      setStats(statsData);
      setPopularPages(pagesData);
      setEventSummary(eventsData);
      setRecentEvents(recentData);
    } catch (error) {
      console.error('Failed to load analytics:', error);
    } finally {
      setLoading(false);
    }
  };

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    return date.toLocaleString('de-DE', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const numbers = [
    { label: 'Besuche', value: stats?.uniqueSessions ?? 0 },
    { label: 'Seitenaufrufe', value: stats?.totalPageViews ?? 0 },
    { label: 'Aktionen', value: stats?.totalEvents ?? 0 },
    { label: 'Seiten je Besuch', value: stats?.uniqueSessions ? (stats.totalPageViews / stats.uniqueSessions).toFixed(1).replace('.', ',') : '0' },
  ];
  const ranking = (rows: { name: string; count: number }[]) => rows.length === 0 ? <EmptyState>Noch keine Daten.</EmptyState> : (
    <ul className="divide-y divide-studio-line">
      {rows.map(r => (
        <li key={r.name} className="flex items-center justify-between gap-4 py-2 text-sm">
          <span className="min-w-0 truncate">{r.name}</span>
          <span className="font-medium tabular-nums">{r.count}</span>
        </li>
      ))}
    </ul>
  );

  return (
    <Page>
      <PageHeader title="Besucher" description="Nutzung der öffentlichen Webseite. Gezählt wird nur mit Cookie-Zustimmung, der Admin-Bereich nicht." />
      <Tabs label="Zeitraum" active={String(timeRange) as '7' | '30' | '90'} onChange={k => setTimeRange(Number(k) as 7 | 30 | 90)}
        items={[{ key: '7', label: '7 Tage' }, { key: '30', label: '30 Tage' }, { key: '90', label: '90 Tage' }]} />
      {loading ? <Loading /> : (
        <>
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {numbers.map(n => (
              <div key={n.label} className="rounded-surface border border-studio-line bg-studio-panel p-4 md:p-5">
                <dt className="text-sm text-studio-muted">{n.label}</dt>
                <dd className="mt-2 text-3xl font-semibold tabular-nums">{n.value}</dd>
              </div>
            ))}
          </dl>
          <div className="grid gap-4 lg:grid-cols-2">
            <Section title="Beliebte Seiten">{ranking(popularPages.map(x => ({ name: x.page_path, count: x.view_count })))}</Section>
            <Section title="Aktionen nach Art">{ranking(eventSummary.map(x => ({ name: x.event_type, count: x.event_count })))}</Section>
          </div>
          <Section title="Letzte Aktionen">
            {recentEvents.length === 0 ? <EmptyState>Noch keine Aktionen.</EmptyState> : (
              <ul className="divide-y divide-studio-line">
                {recentEvents.map(e => (
                  <li key={e.id} className="grid gap-1 py-2 text-sm md:grid-cols-[12rem_1fr_auto] md:gap-4">
                    <span className="font-medium">{e.event_type}</span>
                    <span className="min-w-0 truncate text-studio-muted">{e.event_data ? JSON.stringify(e.event_data) : '–'}</span>
                    <span className="tabular-nums text-studio-muted">{formatDate(e.created_at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </>
      )}
    </Page>
  );
}
