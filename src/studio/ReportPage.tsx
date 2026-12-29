import { errorText } from './steps/errorText';
import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Loader2, Upload } from 'lucide-react';
import { loadStudio } from './studioService';
import type { StudioTopic } from './types';
import { repo } from './repo';
import type { StudioRun } from './ai';
import { loadAllSocialPosts, PLATFORM_LABELS, type StudioSocialPost } from './social';
import { importDailyStats, loadDailyStats, parseSpotifyCsv, type DailyStat } from './stats';
import { buildMonthlyReport, monthLabel, reportToText } from './report';
import ToastMessages from './steps/ToastMessages';
import { buttonClass, compactFieldClass, cardClass, sectionTitleClass } from './ui/styles';
import { Page, PageHeader, Loading } from './ui';

const RATING_CLASS = { pushen: 'text-studio-ok', halten: 'text-studio-ink', pausieren: 'text-studio-danger' } as const;

export default function ReportPage() {
  const [topics, setTopics] = useState<StudioTopic[]>([]);
  const [posts, setPosts] = useState<StudioSocialPost[]>([]);
  const [stats, setStats] = useState<DailyStat[]>([]);
  const [runs, setRuns] = useState<StudioRun[]>([]);
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const [studio, p, s, r] = await Promise.all([
          loadStudio(), loadAllSocialPosts(), loadDailyStats(),
          repo.list<StudioRun>('studio_runs', { order: 'created_at' }),
        ]);
        setTopics(studio.topics); setPosts(p); setStats(s); setRuns(r);
      } catch (e) {
        setError(errorText(e));
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const report = useMemo(() => buildMonthlyReport(month, topics, posts, stats, runs), [month, topics, posts, stats, runs]);
  const months = useMemo(() => {
    const set = new Set<string>([new Date().toISOString().slice(0, 7)]);
    topics.forEach(t => t.publish_date && set.add(t.publish_date.slice(0, 7)));
    stats.forEach(s => set.add(s.day.slice(0, 7)));
    return [...set].sort().reverse();
  }, [topics, stats]);

  const upload = async (file: File | null) => {
    if (!file) return;
    setBusy(true); setError(null); setNotice(null);
    try {
      const releases = topics.map(t => t.publish_date).filter((d): d is string => !!d);
      const rows = parseSpotifyCsv(await file.text(), releases);
      await importDailyStats(rows);
      setStats(await loadDailyStats());
      const flagged = rows.filter(r => r.suspicious).length;
      setNotice(`${rows.length} Tage eingelesen (${rows[0].day.split('-').reverse().join('.')} bis ${rows[rows.length - 1].day.split('-').reverse().join('.')})${flagged ? `, ${flagged} auffällige Tage markiert` : ''}.`);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <Page><Loading /></Page>;

  const diff = report.podcastPlays !== null && report.podcastPlaysPrev
    ? Math.round(((report.podcastPlays - report.podcastPlaysPrev) / report.podcastPlaysPrev) * 100) : null;

  return (
    <Page>
        <PageHeader title="Zahlen" />
        <ToastMessages error={error} notice={notice} />

        <section className={cardClass}>
          <h2 className={sectionTitleClass}>Zahlen von Spotify aktualisieren</h2>
          <p className="text-sm text-studio-muted">
            In Spotify for Creators unter Analytics den Export „Performance insgesamt“ als CSV herunterladen und hier auswählen.
            Die Datei enthält Tageswerte für den ganzen Podcast. Auffällige Ausschläge außerhalb der Erscheinungstage werden als möglicher Bot-Verkehr markiert und im Bericht herausgerechnet; die 7-Tage-Abrufe pro Folge tragt ihr weiter im Schritt „Social Media“ ein.
          </p>
          <label className={buttonClass('primary', `cursor-pointer ${busy ? 'opacity-50 pointer-events-none' : ''}`)}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} CSV-Datei wählen
            <input type="file" accept=".csv,text/csv" className="hidden" data-testid="stats-file" onChange={e => upload(e.target.files?.[0] ?? null)} />
          </label>
          <p className="text-xs text-studio-muted">{stats.length ? `Gespeichert: ${stats.length} Tage bis ${stats[stats.length - 1].day.split('-').reverse().join('.')}` : 'Noch keine Tageswerte gespeichert.'}</p>
        </section>

        <section className={cardClass} data-testid="report">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className={sectionTitleClass}>Monatsbericht</h2>
            <div className="flex items-center gap-2">
              <select value={month} onChange={e => setMonth(e.target.value)} aria-label="Monat"
                className={compactFieldClass}>
                {months.map(m => <option key={m} value={m}>{monthLabel(m)}</option>)}
              </select>
              <button onClick={async () => { await navigator.clipboard.writeText(reportToText(report)); setCopied(true); setTimeout(() => setCopied(false), 2000); }}
                className={buttonClass('secondary', '', 'sm')}>
                {copied ? <Check className="h-4 w-4 text-studio-ok" /> : <Copy className="h-4 w-4" />} Als Text kopieren
              </button>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-surface border border-studio-line p-3">
              <p className="text-xs text-studio-muted">Abrufe Podcast gesamt</p>
              <p className="text-2xl font-semibold">{report.podcastPlays ?? '–'}</p>
              <p className="text-xs text-studio-muted">{diff !== null ? `${diff >= 0 ? '+' : ''}${diff} % zum Vormonat` : 'ohne Vergleich'}{report.suspiciousDays.length ? ` · ${report.suspiciousDays.length} Ausschläge herausgerechnet` : ''}</p>
            </div>
            <div className="rounded-surface border border-studio-line p-3">
              <p className="text-xs text-studio-muted">Folgen erschienen</p>
              <p className="text-2xl font-semibold">{report.episodes.length}</p>
              <p className="text-xs text-studio-muted">Ziel: 2 pro Monat</p>
            </div>
            <div className="rounded-surface border border-studio-line p-3">
              <p className="text-xs text-studio-muted">KI-Kosten</p>
              <p className="text-2xl font-semibold">{report.aiCostUsd.toFixed(2)} USD</p>
              <p className="text-xs text-studio-muted">nur Server-Aufträge</p>
            </div>
          </div>

          {report.episodes.length > 0 && (
            <div>
              <h3 className="font-medium mb-1">Folgen</h3>
              <ul className="text-sm space-y-1">
                {report.episodes.map((e, i) => (
                  <li key={i} className="flex justify-between gap-3">
                    <span>{e.number !== null && <span className="text-studio-muted mr-1">#{e.number}</span>}{e.title}</span>
                    <span className={e.rating ? RATING_CLASS[e.rating] : 'text-studio-muted'}>{e.views ?? '–'} {e.rating ?? ''}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {report.platforms.length > 0 && (
            <div>
              <h3 className="font-medium mb-1">Social Media</h3>
              <ul className="text-sm space-y-1">
                {report.platforms.map(p => (
                  <li key={p.platform} className="flex justify-between gap-3">
                    <span>{PLATFORM_LABELS[p.platform]}</span>
                    <span className="text-studio-ink">{p.posts} Beiträge · {p.views} Abrufe{p.withViews < p.posts ? ` (bei ${p.posts - p.withViews} fehlt die Zahl)` : ''}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div>
            <h3 className="font-medium mb-1">Empfehlungen</h3>
            <ul className="list-disc pl-5 text-sm text-studio-ink space-y-1" data-testid="recommendations">
              {(report.recommendations.length ? report.recommendations : ['Keine Auffälligkeiten.']).map((r, i) => <li key={i}>{r}</li>)}
            </ul>
          </div>
        </section>
      </Page>
  );
}
