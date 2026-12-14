import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Lightbulb, Loader2, Plus, RotateCcw, Search, Sparkles } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import AdminNav from '../components/AdminNav';
import TopicEditor from './TopicEditor';
import { download, exportAll, loadStudio, setApproval, topicsToCsv, updateTopic } from './studioService';
import { useCurrentMemberId } from './useCurrentMember';
import {
  ApprovalColor,
  COLOR_LABELS,
  STATUS_LABELS,
  StudioApproval,
  StudioMember,
  StudioTopic,
  TopicDraft,
  summarizeApprovals,
  nextEpisodeNumber,
  View,
  viewOf,
} from './types';

const VIEWS: { key: View; label: string }[] = [
  { key: 'planung', label: 'Planung' },
  { key: 'ideen', label: 'Themenideen' },
  { key: 'archiv', label: 'Archiv' },
  { key: 'abgelehnt', label: 'Abgelehnt' },
  { key: 'alle', label: 'Alle' },
];

const DOT: Record<ApprovalColor, string> = {
  gruen: 'bg-emerald-500',
  gelb: 'bg-amber-400',
  rot: 'bg-rose-500',
};

const SUMMARY_BADGE = {
  freigegeben: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
  klaeren: 'bg-amber-400/15 text-amber-200 border-amber-400/40',
  offen: 'bg-slate-500/15 text-slate-300 border-slate-500/40',
} as const;

const SUMMARY_LABEL = { freigegeben: 'Freigegeben', klaeren: 'Klären', offen: 'Offen' } as const;

function formatDate(d: string | null) {
  if (!d) return '–';
  const [y, m, day] = d.split('-');
  return `${day}.${m}.${y}`;
}

const menuItem = 'block w-full text-left px-3 py-2 text-sm text-slate-200 hover:bg-white/5';

export default function StudioPage() {
  const navigate = useNavigate();
  const [topics, setTopics] = useState<StudioTopic[]>([]);
  const [members, setMembers] = useState<StudioMember[]>([]);
  const [approvals, setApprovals] = useState<StudioApproval[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<View>('planung');
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const currentMemberId = useCurrentMemberId(members);

  useEffect(() => {
    loadStudio()
      .then(d => {
        setTopics(d.topics);
        setMembers(d.members);
        setApprovals(d.approvals);
      })
      .catch(e => setError(e?.message ?? 'Laden fehlgeschlagen'))
      .finally(() => setLoading(false));
  }, []);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return topics
      .filter(t => view === 'alle' || viewOf(t) === view)
      .filter(t => !q || [t.title, t.summary, t.notes].some(x => x?.toLowerCase().includes(q)))
      .sort((a, b) =>
        view === 'planung'
          ? (a.episode_number ?? Number.MAX_SAFE_INTEGER) - (b.episode_number ?? Number.MAX_SAFE_INTEGER)
          : (b.episode_number ?? -1) - (a.episode_number ?? -1) || a.title.localeCompare(b.title),
      );
  }, [topics, view, query]);

  const toDraft = (t: StudioTopic): TopicDraft => ({
    episode_number: t.episode_number,
    title: t.title,
    status: t.status,
    recording_date: t.recording_date,
    publish_date: t.publish_date,
    summary: t.summary,
    notes: t.notes,
    duration_minutes: t.duration_minutes,
    transcript_state: t.transcript_state,
    views_first_7_days: t.views_first_7_days,
  });

  const moveTopic = async (t: StudioTopic, target: 'ideen' | 'planung') => {
    setError(null);
    try {
      if (target === 'ideen') {
        if (t.episode_number !== null && !window.confirm(`Folge #${t.episode_number} („${t.title}“) zurück in „Themenideen“ verschieben? Die Folgennummer wird dabei entfernt.`)) {
          return;
        }
        const saved = await updateTopic(t.id, { ...toDraft(t), status: 'vorschlag', episode_number: null });
        setTopics(list => list.map(x => (x.id === saved.id ? saved : x)));
      } else {
        const wasRejected = t.status === 'abgelehnt';
        const saved = await updateTopic(t.id, { ...toDraft(t), status: 'angenommen' });
        setTopics(list => list.map(x => (x.id === saved.id ? saved : x)));
        if (wasRejected && currentMemberId) {
          const a = await setApproval(t.id, currentMemberId, 'gruen', '');
          setApprovals(list => [...list.filter(x => !(x.topic_id === t.id && x.member_id === currentMemberId)), a]);
        }
      }
    } catch (e) {
      setError((e as Error)?.message ?? 'Verschieben fehlgeschlagen');
    }
  };

  const handleExport = async (kind: 'json' | 'csv') => {
    const stamp = new Date().toISOString().slice(0, 10);
    try {
      if (kind === 'csv') {
        download(`redaktionsplan-${stamp}.csv`, topicsToCsv(topics), 'text/csv;charset=utf-8');
      } else {
        const data = await exportAll();
        download(`studio-sicherung-${stamp}.json`, JSON.stringify(data, null, 2), 'application/json');
      }
    } catch (e) {
      setError((e as Error)?.message ?? 'Export fehlgeschlagen');
    }
  };

  return (
    <div className="min-h-screen bg-page-bg text-white">
      <AdminNav />
      <main className="mx-auto max-w-5xl px-4 md:px-8 py-8">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
          <div>
            <h1 className="text-3xl font-bold">Redaktionsplan</h1>
            <p className="text-slate-400 mt-1">Thema anklicken, um die Folge Schritt für Schritt vorzubereiten.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={() => setCreating(c => !c)}
              className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 font-medium text-slate-900 hover:bg-cyan-400">
              <Plus className="h-4 w-4" /> Neues Thema
            </button>
            <Link to="/admin/studio/themenfinder"
              className="inline-flex items-center gap-2 rounded-lg border border-cyan-400/50 px-4 py-2 text-cyan-200 hover:bg-cyan-400/10">
              <Sparkles className="h-4 w-4" /> Themen suchen
            </Link>
            <details className="relative">
              <summary className="list-none cursor-pointer inline-flex items-center gap-1 rounded-lg border border-white/15 px-3 py-2 text-slate-200 hover:bg-white/5">
                Mehr <ChevronDown className="h-4 w-4" />
              </summary>
              <div className="absolute right-0 z-20 mt-1 w-56 overflow-hidden rounded-lg border border-white/15 bg-slate-900 shadow-xl">
                <Link to="/admin/studio/kalender" className={menuItem}>Social-Media-Kalender</Link>
                <Link to="/admin/studio/archiv" className={menuItem}>In alten Folgen suchen</Link>
                <Link to="/admin/studio/bericht" className={menuItem}>Zahlen und Monatsbericht</Link>
                <Link to="/admin/studio/gastauftritte" className={menuItem}>Gastauftritte</Link>
                <button onClick={() => handleExport('csv')} className={menuItem}>Als Tabelle herunterladen (CSV)</button>
                <button onClick={() => handleExport('json')} className={menuItem}>Sicherung herunterladen</button>
                <Link to="/admin/studio/einstellungen" className={menuItem}>Einstellungen</Link>
              </div>
            </details>
          </div>
        </div>

        {error && <p className="mb-4 rounded-lg bg-rose-500/15 border border-rose-500/40 px-3 py-2 text-rose-200">{error}</p>}

        {creating && (
          <div className="mb-6">
            <TopicEditor
              topic={null}
              members={members}
              approvals={approvals}
              currentMemberId={currentMemberId}
              newDefaults={view === 'planung' ? { episode_number: nextEpisodeNumber(topics) } : undefined}
              onClose={() => setCreating(false)}
              onSaved={t => navigate(`/admin/studio/folge/${t.id}?schritt=thema`)}
              onDeleted={() => setCreating(false)}
              onApprovalChanged={() => undefined}
            />
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 mb-4">
          {VIEWS.map(v => (
            <button key={v.key} onClick={() => setView(v.key)}
              className={`rounded-full px-4 py-1.5 text-sm ${view === v.key ? 'bg-white text-slate-900' : 'bg-white/5 text-slate-300 hover:bg-white/10'}`}>
              {v.label}
            </button>
          ))}
          <label className="relative ml-auto w-full sm:w-64">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
            <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Im Plan suchen"
              className="w-full rounded-lg bg-slate-800/80 border border-white/10 pl-9 pr-3 py-2 text-sm focus:outline-none focus:border-cyan-400" />
          </label>
        </div>

        {loading ? (
          <div className="flex justify-center py-20"><Loader2 className="h-10 w-10 animate-spin text-cyan-400" /></div>
        ) : (
          <ul className="space-y-2" data-testid="topic-list">
            {visible.length === 0 && <li className="text-slate-400 py-8 text-center">Keine Einträge.</li>}
            {visible.map(t => {
              const summary = summarizeApprovals(t.id, members, approvals);
              const currentView = viewOf(t);
              return (
                <li key={t.id}>
                  <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-slate-900/60 px-4 py-3 transition-colors hover:border-cyan-400/60">
                    <Link to={`/admin/studio/folge/${t.id}`} className="flex min-w-0 flex-1 items-start gap-3">
                      <span className="text-slate-500 font-mono text-sm w-9 shrink-0 pt-0.5">
                        {t.episode_number !== null ? `#${t.episode_number}` : '–'}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-white leading-snug">{t.title}</p>
                        <p className="text-xs text-slate-400 mt-1">
                          {STATUS_LABELS[t.status]}
                          {t.recording_date && ` · Aufnahme ${formatDate(t.recording_date)}`}
                          {t.publish_date && ` · ${t.status === 'veroeffentlicht' ? 'erschienen' : 'Veröffentlichung'} ${formatDate(t.publish_date)}`}
                          {t.views_first_7_days !== null && ` · ${t.views_first_7_days} Abrufe`}
                          {t.source === 'ki' && ' · Vorschlag der KI'}
                        </p>
                      </div>
                      {t.status !== 'veroeffentlicht' && (
                        <div className="flex flex-col items-end gap-1 shrink-0">
                          {t.status === 'abgelehnt' ? (
                            <span className="rounded-full border px-2 py-0.5 text-[11px] bg-rose-500/15 text-rose-200 border-rose-500/40">Abgelehnt</span>
                          ) : (
                            <span className={`rounded-full border px-2 py-0.5 text-[11px] ${SUMMARY_BADGE[summary]}`}>{SUMMARY_LABEL[summary]}</span>
                          )}
                          <span className="flex gap-1.5">
                            {members.map(m => {
                              const a = approvals.find(x => x.topic_id === t.id && x.member_id === m.id);
                              return (
                                <span key={m.id} title={`${m.name}: ${a ? COLOR_LABELS[a.color] : 'noch offen'}`}
                                  className="flex items-center gap-1 text-[11px] text-slate-400">
                                  <span className={`h-2.5 w-2.5 rounded-full ${a ? DOT[a.color] : 'bg-slate-600'}`} />
                                  {m.name.charAt(0)}
                                </span>
                              );
                            })}
                          </span>
                        </div>
                      )}
                      <ChevronRight className="h-5 w-5 text-slate-600 shrink-0 self-center" />
                    </Link>
                    {currentView === 'planung' && (
                      <button
                        type="button"
                        onClick={() => moveTopic(t, 'ideen')}
                        title="Zurück in Themenideen verschieben"
                        className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-amber-400/40 px-2.5 py-1.5 text-xs text-amber-200 hover:bg-amber-400/10"
                      >
                        <Lightbulb className="h-3.5 w-3.5" /> Ideen
                      </button>
                    )}
                    {currentView === 'abgelehnt' && (
                      <button
                        type="button"
                        onClick={() => moveTopic(t, 'planung')}
                        title="Wieder in die Planung aufnehmen"
                        className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-emerald-400/40 px-2.5 py-1.5 text-xs text-emerald-200 hover:bg-emerald-400/10"
                      >
                        <RotateCcw className="h-3.5 w-3.5" /> Planung
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </main>
    </div>
  );
}
