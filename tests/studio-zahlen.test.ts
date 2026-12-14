import { describe, expect, it } from 'vitest';
import { markSuspicious, parseSpotifyCsv, type DailyStat } from '../src/studio/stats';
import { buildMonthlyReport, prevMonth, reportToText } from '../src/studio/report';
import type { StudioTopic } from '../src/studio/types';

// Kopf und Format wie der echte Export „Performance insgesamt“
const HEAD = '﻿Datum,Wiedergaben und Downloads,Wiedergaben (auf Spotify),Downloads (alle anderen Plattformen),Hörer*innen,Publikum (auf Spotify),Publikum (alle anderen Plattformen)';

describe('Spotify-CSV', () => {
  it('liest das echte Format mit BOM, deutschem Datum und leeren Zellen', () => {
    const rows = parseSpotifyCsv(`${HEAD}\n28.10.2025,5,5,,2,2,\n29.10.2025,7,3,4,7,3,4\n`);
    expect(rows).toEqual([
      { day: '2025-10-28', plays: 5, plays_spotify: 5, downloads_other: null, listeners: 2, suspicious: false },
      { day: '2025-10-29', plays: 7, plays_spotify: 3, downloads_other: 4, listeners: 7, suspicious: false },
    ]);
  });

  it('meldet falsche Dateien verständlich', () => {
    expect(() => parseSpotifyCsv('a,b\n1,2')).toThrow('Performance insgesamt');
    expect(() => parseSpotifyCsv('')).toThrow();
  });

  it('markiert Ausschläge wie den Bot-Verkehr am 4.12.2026', () => {
    const days: DailyStat[] = Array.from({ length: 30 }, (_, i) => ({
      day: `2026-11-${String(i + 1).padStart(2, '0')}`, plays: 3, plays_spotify: 1, downloads_other: 2, listeners: 3, suspicious: false,
    }));
    days.push({ day: '2026-12-04', plays: 73, plays_spotify: 1, downloads_other: 72, listeners: 43, suspicious: false });
    days.push({ day: '2026-12-05', plays: 6, plays_spotify: 1, downloads_other: 5, listeners: 5, suspicious: false });
    const m = markSuspicious(days);
    expect(m.filter(d => d.suspicious).map(d => d.day)).toEqual(['2026-12-04']);
    // Ist der 4.12. ein Erscheinungstag (oder 1–2 Tage danach), ist er normal
    expect(markSuspicious(days, ['2026-12-03']).some(d => d.suspicious)).toBe(false);
  });
});

const topic = (n: number, date: string, views: number | null): StudioTopic => ({
  id: `t${n}`, episode_number: n, title: `Folge ${n}`, status: 'veroeffentlicht', recording_date: null, publish_date: date,
  summary: null, notes: null, duration_minutes: null, transcript_state: null, views_first_7_days: views,
  source: 'import', created_at: '', updated_at: '', updated_by_email: null,
});

describe('Monatsbericht', () => {
  const topics = [topic(29, '2026-09-08', 5), topic(30, '2026-09-23', 19), topic(31, '2026-09-29', 29), topic(32, '2026-10-14', 21), topic(4, '2025-11-01', 12)];
  const stats: DailyStat[] = [
    { day: '2026-10-01', plays: 100, plays_spotify: null, downloads_other: null, listeners: null, suspicious: false },
    { day: '2026-09-01', plays: 80, plays_spotify: null, downloads_other: null, listeners: null, suspicious: false },
    { day: '2026-10-02', plays: 70, plays_spotify: null, downloads_other: null, listeners: null, suspicious: true },
  ];
  const posts = [
    { platform: 'tiktok' as const, status: 'veroeffentlicht', scheduled_date: '2026-10-15', views: 300 },
    { platform: 'instagram' as const, status: 'veroeffentlicht', scheduled_date: '2026-10-16', views: null },
    { platform: 'tiktok' as const, status: 'entwurf', scheduled_date: '2026-10-17', views: null },
  ];
  const runs = [{ created_at: '2026-10-03T10:00:00Z', cost_usd: 0.12 }, { created_at: '2026-09-03T10:00:00Z', cost_usd: 5 }];

  it('rechnet Folgen, Abrufe ohne Ausschläge, Kanäle und Kosten', () => {
    const r = buildMonthlyReport('2026-10', topics, posts, stats, runs, '2026-12-14');
    expect(r.episodes).toEqual([{ number: 32, title: 'Folge 32', views: 21, rating: 'halten' }]);
    expect(r.podcastPlays).toBe(100);
    expect(r.podcastPlaysPrev).toBe(80);
    expect(r.suspiciousDays).toEqual([{ day: '2026-10-02', plays: 70 }]);
    expect(r.platforms).toEqual([
      { platform: 'tiktok', posts: 1, views: 300, withViews: 1 },
      { platform: 'instagram', posts: 1, views: 0, withViews: 0 },
    ]);
    expect(r.aiCostUsd).toBeCloseTo(0.12);
    expect(r.recommendations.join(' ')).toContain('Nur eine Folge');
    expect(reportToText(r)).toContain('Abrufe gesamt (ohne Ausschläge): 100 (+25 % zum Vormonat)');
  });

  it('erkennt starke und schwache Folgen und Pausen', () => {
    const sep = buildMonthlyReport('2026-09', topics, [], [], [], '2026-12-14');
    expect(sep.episodes.map(e => e.rating)).toEqual(['pausieren', 'halten', 'pushen']);
    expect(buildMonthlyReport('2026-11', topics, [], [], [], '2026-12-14').recommendations[0]).toContain('keine Folge');
    expect(prevMonth('2026-01')).toBe('2025-12');
  });
});
