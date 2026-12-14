import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, Check, Copy, Loader2 } from 'lucide-react';
import AdminNav from '../components/AdminNav';
import {
  evaluateViews7d,
  formatPostForCopy,
  isPostOverdue,
  loadAllSocialPosts,
  PLATFORM_LABELS,
  SOCIAL_STATUS_LABELS,
  SocialPlatform,
  SocialStatus,
  sortCalendarPosts,
  StudioSocialPost,
  updateSocialPost,
} from './social';
import { loadStudio } from './studioService';
import type { StudioTopic } from './types';
import Notice from './steps/Notice';
import { errorText } from './steps/ui';

type StatusFilter = 'offen' | 'geplant' | 'veroeffentlicht' | 'alle';

function formatDate(iso: string | null): string {
  if (!iso) return 'Ohne Termin';
  const [y, m, d] = iso.split('-');
  return `${d}.${m}.${y}`;
}

/** Folgenübergreifender Social-Media-Kalender (/admin/studio/kalender). */
export default function SocialCalendarPage() {
  const [topics, setTopics] = useState<StudioTopic[]>([]);
  const [posts, setPosts] = useState<StudioSocialPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('offen');
  const [platformFilter, setPlatformFilter] = useState<SocialPlatform | 'alle'>('alle');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([loadStudio(), loadAllSocialPosts()])
      .then(([studio, allPosts]) => {
        setTopics(studio.topics);
        setPosts(allPosts);
      })
      .catch(e => setError(errorText(e)))
      .finally(() => setLoading(false));
  }, []);

  const topicMap = useMemo(() => new Map(topics.map(t => [t.id, t])), [topics]);
  const published = useMemo(() => topics.filter(t => t.status === 'veroeffentlicht'), [topics]);

  const dueMeasurements = useMemo(
    () => topics.filter(t => t.status !== 'abgelehnt' && evaluateViews7d(t, published).dueReminder),
    [topics, published],
  );

  const visible = useMemo(() => {
    return sortCalendarPosts(posts)
      .filter(p => {
        if (statusFilter === 'offen') return p.status !== 'veroeffentlicht';
        if (statusFilter === 'geplant') return p.status === 'geplant';
        if (statusFilter === 'veroeffentlicht') return p.status === 'veroeffentlicht';
        return true;
      })
      .filter(p => platformFilter === 'alle' || p.platform === platformFilter);
  }, [posts, statusFilter, platformFilter]);

  const changeStatus = async (id: string, status: SocialStatus) => {
    setBusyId(id); setError(null); setNotice(null);
    try {
      const saved = await updateSocialPost(id, { status });
      setPosts(list => list.map(x => (x.id === saved.id ? saved : x)));
      setNotice(`Status auf „${SOCIAL_STATUS_LABELS[status]}“ gesetzt.`);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusyId(null);
    }
  };

  const copyPost = async (post: StudioSocialPost) => {
    await navigator.clipboard.writeText(formatPostForCopy(post));
    setCopiedId(post.id);
    setTimeout(() => setCopiedId(c => (c === post.id ? null : c)), 2000);
  };

  return (
    <div className="min-h-screen bg-page-bg text-white">
      <AdminNav />
      <main className="mx-auto max-w-5xl px-4 md:px-8 py-8 space-y-6">
        <Link to="/admin/studio" className="inline-flex items-center gap-2 text-sm text-slate-400 hover:text-white">
          <ArrowLeft className="h-4 w-4" /> Zurück zum Redaktionsplan
        </Link>

        <div>
          <h1 className="text-3xl font-bold">Social-Media-Kalender</h1>
          <p className="text-slate-400 mt-1">
            Alle geplanten und offenen Beiträge über eure Folgen hinweg, chronologisch nach Termin sortiert.
          </p>
        </div>

        <Notice error={error} notice={notice} />

        {dueMeasurements.length > 0 && (
          <div className="rounded-xl border border-amber-400/40 bg-amber-400/10 p-4 space-y-2">
            <p className="flex items-center gap-2 text-sm font-medium text-amber-100">
              <AlertTriangle className="h-4 w-4 text-amber-300 shrink-0" />
              7-Tage-Abrufe aus Spotify for Creators fällig:
            </p>
            <ul className="space-y-1 pl-6 text-sm">
              {dueMeasurements.map(t => (
                <li key={t.id}>
                  <Link to={`/admin/studio/folge/${t.id}?schritt=social`} className="text-cyan-300 hover:underline">
                    {t.episode_number !== null ? `#${t.episode_number} ` : ''}{t.title}
                  </Link>
                  {t.publish_date && <span className="text-slate-400 ml-2">(erschienen {formatDate(t.publish_date)})</span>}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {([
              ['offen', 'Offen'],
              ['geplant', 'Nur Geplant'],
              ['veroeffentlicht', 'Veröffentlicht'],
              ['alle', 'Alle'],
            ] as [StatusFilter, string][]).map(([key, text]) => (
              <button
                key={key}
                onClick={() => setStatusFilter(key)}
                className={`rounded-full px-3.5 py-1.5 text-sm ${
                  statusFilter === key ? 'bg-white text-slate-900 font-medium' : 'bg-white/5 text-slate-300 hover:bg-white/10'
                }`}>
                {text}
              </button>
            ))}
          </div>

          <select
            aria-label="Nach Kanal filtern"
            value={platformFilter}
            onChange={e => setPlatformFilter(e.target.value as SocialPlatform | 'alle')}
            className="rounded-lg bg-slate-800/80 border border-white/10 px-3 py-1.5 text-sm text-white focus:outline-none focus:border-cyan-400">
            <option value="alle">Alle Kanäle</option>
            {Object.entries(PLATFORM_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>

        {loading ? (
          <div className="flex justify-center py-20"><Loader2 className="h-10 w-10 animate-spin text-cyan-400" /></div>
        ) : visible.length === 0 ? (
          <p className="rounded-2xl border border-white/10 bg-slate-900/50 py-12 text-center text-slate-400">
            Keine Beiträge für diesen Filter. Beiträge entstehen im Schritt „Social Media“ der jeweiligen Folge.
          </p>
        ) : (
          <ul className="space-y-3" data-testid="calendar-list">
            {visible.map(p => {
              const t = topicMap.get(p.topic_id);
              const overdue = isPostOverdue(p);
              return (
                <li
                  key={p.id}
                  className={`rounded-xl border p-4 space-y-2 ${
                    overdue ? 'border-amber-400/50 bg-amber-400/5' : 'border-white/10 bg-slate-900/70'
                  }`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm text-cyan-300">{formatDate(p.scheduled_date)}</span>
                      {overdue && (
                        <span className="rounded-full border border-amber-400/50 bg-amber-400/15 px-2 py-0.5 text-[11px] text-amber-200">
                          Überfällig
                        </span>
                      )}
                      <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-xs font-medium text-white">
                        {PLATFORM_LABELS[p.platform]}
                      </span>
                      <span className="text-xs text-slate-400">{SOCIAL_STATUS_LABELS[p.status]}</span>
                      {t && (
                        <Link
                          to={`/admin/studio/folge/${t.id}?schritt=social`}
                          className="text-xs text-slate-300 hover:text-cyan-300 hover:underline">
                          · {t.episode_number !== null ? `#${t.episode_number} ` : ''}{t.title}
                        </Link>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => copyPost(p)}
                        className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2.5 py-1 text-xs text-cyan-200 hover:bg-white/5">
                        {copiedId === p.id ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                        Kopieren
                      </button>
                      {p.status !== 'geplant' && (
                        <button
                          type="button"
                          disabled={busyId === p.id}
                          onClick={() => changeStatus(p.id, 'geplant')}
                          className="rounded-lg border border-cyan-400/40 px-2.5 py-1 text-xs text-cyan-200 hover:bg-cyan-400/10">
                          Als geplant
                        </button>
                      )}
                      {p.status !== 'veroeffentlicht' && (
                        <button
                          type="button"
                          disabled={busyId === p.id}
                          onClick={() => changeStatus(p.id, 'veroeffentlicht')}
                          className="rounded-lg bg-emerald-500/20 border border-emerald-500/40 px-2.5 py-1 text-xs text-emerald-200 hover:bg-emerald-500/30">
                          Veröffentlicht
                        </button>
                      )}
                    </div>
                  </div>

                  {p.hook && <p className="font-medium text-white text-sm">{p.hook}</p>}
                  {p.body && <p className="text-sm text-slate-300 whitespace-pre-line">{p.body}</p>}
                  {p.hashtags && <p className="text-xs text-slate-400">{p.hashtags}</p>}
                </li>
              );
            })}
          </ul>
        )}
      </main>
    </div>
  );
}
