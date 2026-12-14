import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Check, Copy, Loader2, Upload } from 'lucide-react';
import AdminNav from '../components/AdminNav';
import { loadStudio } from './studioService';
import type { StudioTopic } from './types';
import { repo } from './repo';
import type { StudioRun } from './ai';
import { loadAllSocialPosts, PLATFORM_LABELS, type StudioSocialPost } from './social';
import { importDailyStats, loadDailyStats, parseSpotifyCsv, type DailyStat } from './stats';
import { buildMonthlyReport, monthLabel, reportToText } from './report';
import { card, errorText } from './steps/ui';
import Notice from './steps/Notice';

const RATING_CLASS = { pushen: 'text-emerald-300', halten: 'text-slate-300', pausieren: 'text-rose-300' } as const;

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

  if (loading) return <div className="min-h-screen bg-page-bg flex items-center justify-center"><Loader2 className="h-10 w-10 animate-spin text-cyan-400" /></div>;

  const diff = report.podcastPlays !== null && report.podcastPlaysPrev
    ? Math.round(((report.podcastPlays - report.podcastPlaysPrev) / report.podcastPlaysPrev) * 100) : null;

  return (
    <div className="min-h-screen bg-page-bg text-white">
      <AdminNav />
      <main className="mx-auto max-w-5xl px-4 md:px-8 py-8 space-y-6">
        <Link to="/admin/studio" className="inline-flex items-center gap-2 text-sm text-slate-400 hover:text-white"><ArrowLeft className="h-4 w-4" /> Alle Themen</Link>
        <h1 className="text-2xl md:text-3xl font-bold">Zahlen und Monatsbericht</h1>
        <Notice error={error} notice={notice} />

        <section className={card}>
          <h2 className="text-lg font-semibold">Zahlen von Spotify aktualisieren</h2>
          <p className="text-sm text-slate-400">
            In Spotify for Creators unter Analytics den Export „Performance insgesamt“ als CSV herunterladen und hier auswählen.
            Die Datei enthält Tageswerte für den ganzen Podcast. Auffällige Ausschläge außerhalb der Erscheinungstage werden als möglicher Bot-Verkehr markiert und im Bericht herausgerechnet; die 7-Tage-Abrufe pro Folge tragt ihr weiter im Schritt „Social Media“ ein.
          </p>
          <label className={`inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-sm font-medium text-slate-900 hover:bg-cyan-400 cursor-pointer ${busy ? 'opacity-50 pointer-events-none' : ''}`}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} CSV-Datei wählen
            <input type="file" accept=".csv,text/csv" className="hidden" data-testid="stats-file" onChange={e => upload(e.target.files?.[0] ?? null)} />
          </label>
          <p className="text-xs text-slate-500">{stats.length ? `Gespeichert: ${stats.length} Tage bis ${stats[stats.length - 1].day.split('-').reverse().join('.')}` : 'Noch keine Tageswerte gespeichert.'}</p>
        </section>

        <section className={card} data-testid="report">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">Monatsbericht</h2>
            <div className="flex items-center gap-2">
              <select value={month} onChange={e => setMonth(e.target.value)} aria-label="Monat"
                className="rounded bg-slate-800 border border-white/15 px-2 py-1 text-sm text-white">
                {months.map(m => <option key={m} value={m}>{monthLabel(m)}</option>)}
              </select>
              <button onClick={async () => { await navigator.clipboard.writeText(reportToText(report)); setCopied(true); setTimeout(() => setCopied(false), 2000); }}
                className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-3 py-1.5 text-sm text-slate-200 hover:bg-white/5">
                {copied ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />} Als Text kopieren
              </button>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-white/10 p-3">
              <p className="text-xs text-slate-400">Abrufe Podcast gesamt</p>
              <p className="text-2xl font-semibold">{report.podcastPlays ?? '–'}</p>
              <p className="text-xs text-slate-400">{diff !== null ? `${diff >= 0 ? '+' : ''}${diff} % zum Vormonat` : 'ohne Vergleich'}{report.suspiciousDays.length ? ` · ${report.suspiciousDays.length} Ausschläge herausgerechnet` : ''}</p>
            </div>
            <div className="rounded-xl border border-white/10 p-3">
              <p className="text-xs text-slate-400">Folgen erschienen</p>
              <p className="text-2xl font-semibold">{report.episodes.length}</p>
              <p className="text-xs text-slate-400">Ziel: 2 pro Monat</p>
            </div>
            <div className="rounded-xl border border-white/10 p-3">
              <p className="text-xs text-slate-400">KI-Kosten</p>
              <p className="text-2xl font-semibold">{report.aiCostUsd.toFixed(2)} USD</p>
              <p className="text-xs text-slate-400">nur Server-Aufträge</p>
            </div>
          </div>

          {report.episodes.length > 0 && (
            <div>
              <h3 className="font-medium mb-1">Folgen</h3>
              <ul className="text-sm space-y-1">
                {report.episodes.map((e, i) => (
                  <li key={i} className="flex justify-between gap-3">
                    <span>{e.number !== null && <span className="text-slate-500 mr-1">#{e.number}</span>}{e.title}</span>
                    <span className={e.rating ? RATING_CLASS[e.rating] : 'text-slate-500'}>{e.views ?? '–'} {e.rating ?? ''}</span>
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
                    <span className="text-slate-300">{p.posts} Beiträge · {p.views} Abrufe{p.withViews < p.posts ? ` (bei ${p.posts - p.withViews} fehlt die Zahl)` : ''}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div>
            <h3 className="font-medium mb-1">Empfehlungen</h3>
            <ul className="list-disc pl-5 text-sm text-slate-200 space-y-1" data-testid="recommendations">
              {(report.recommendations.length ? report.recommendations : ['Keine Auffälligkeiten.']).map((r, i) => <li key={i}>{r}</li>)}
            </ul>
          </div>
        </section>
      </main>
    </div>
  );
}
