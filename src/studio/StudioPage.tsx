import { useEffect, useMemo, useState } from 'react';
import { Archive, Download, Loader2, Plus, Search, Settings, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import AdminNav from '../components/AdminNav';
import { useAuth } from '../contexts/AuthContext';
import TopicEditor from './TopicEditor';
import { download, exportAll, loadStudio, topicsToCsv } from './studioService';
import {
  ApprovalColor,
  STATUS_LABELS,
  StudioApproval,
  StudioMember,
  StudioTopic,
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

export default function StudioPage() {
  const { user } = useAuth();
  const [topics, setTopics] = useState<StudioTopic[]>([]);
  const [members, setMembers] = useState<StudioMember[]>([]);
  const [approvals, setApprovals] = useState<StudioApproval[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<View>('planung');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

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

  const currentMemberId = useMemo(
    () => members.find(m => m.email.toLowerCase() === (user?.email ?? '').toLowerCase())?.id ?? null,
    [members, user?.email],
  );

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

  const selected = topics.find(t => t.id === selectedId) ?? null;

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
      <main className="mx-auto max-w-7xl px-4 md:px-8 py-8">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
          <div>
            <h1 className="text-3xl font-bold">Redaktionsplan</h1>
            <p className="text-slate-400 mt-1">Ein Thema ist freigegeben, wenn alle auf Grün stehen.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => { setCreating(true); setSelectedId(null); }}
              className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 font-medium text-slate-900 hover:bg-cyan-400">
              <Plus className="h-4 w-4" /> Neues Thema
            </button>
            <button onClick={() => handleExport('csv')}
              className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-slate-200 hover:bg-white/5">
              <Download className="h-4 w-4" /> CSV
            </button>
            <Link to="/admin/studio/themenfinder"
              className="inline-flex items-center gap-2 rounded-lg border border-cyan-400/50 px-3 py-2 text-cyan-200 hover:bg-cyan-400/10">
              <Sparkles className="h-4 w-4" /> Themen suchen
            </Link>
            <Link to="/admin/studio/archiv"
              className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-slate-200 hover:bg-white/5">
              <Archive className="h-4 w-4" /> Archivsuche
            </Link>
            <Link to="/admin/studio/einstellungen"
              className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-slate-200 hover:bg-white/5">
              <Settings className="h-4 w-4" /> Einstellungen
            </Link>
            <button onClick={() => handleExport('json')}
              className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-slate-200 hover:bg-white/5">
              <Download className="h-4 w-4" /> Sicherung
            </button>
          </div>
        </div>

        {error && <p className="mb-4 rounded-lg bg-rose-500/15 border border-rose-500/40 px-3 py-2 text-rose-200">{error}</p>}

        <div className="flex flex-wrap items-center gap-2 mb-4">
          {VIEWS.map(v => (
            <button key={v.key} onClick={() => setView(v.key)}
              className={`rounded-full px-4 py-1.5 text-sm ${view === v.key ? 'bg-white text-slate-900' : 'bg-white/5 text-slate-300 hover:bg-white/10'}`}>
              {v.label}
            </button>
          ))}
          <label className="relative ml-auto w-full sm:w-64">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
            <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Suchen"
              className="w-full rounded-lg bg-slate-800/80 border border-white/10 pl-9 pr-3 py-2 text-sm focus:outline-none focus:border-cyan-400" />
          </label>
        </div>

        {loading ? (
          <div className="flex justify-center py-20"><Loader2 className="h-10 w-10 animate-spin text-cyan-400" /></div>
        ) : (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
            <ul className="space-y-2" data-testid="topic-list">
              {visible.length === 0 && <li className="text-slate-400 py-8 text-center">Keine Einträge.</li>}
              {visible.map(t => {
                const summary = summarizeApprovals(t.id, members, approvals);
                return (
                  <li key={t.id}>
                    <button onClick={() => { setSelectedId(t.id); setCreating(false); }}
                      className={`w-full text-left rounded-xl border px-4 py-3 transition-colors ${selectedId === t.id ? 'border-cyan-400 bg-cyan-400/5' : 'border-white/10 bg-slate-900/60 hover:border-white/25'}`}>
                      <div className="flex items-start gap-3">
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
                                  <span key={m.id} title={`${m.name}: ${a ? a.color : 'offen'}`}
                                    className="flex items-center gap-1 text-[11px] text-slate-400">
                                    <span className={`h-2.5 w-2.5 rounded-full ${a ? DOT[a.color] : 'bg-slate-600'}`} />
                                    {m.name.charAt(0)}
                                  </span>
                                );
                              })}
                            </span>
                          </div>
                        )}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>

            <div className="lg:sticky lg:top-6 self-start">
              {(selected || creating) ? (
                <TopicEditor
                  topic={creating ? null : selected}
                  archive={topics.filter(x => x.status === 'veroeffentlicht')}
                  newDefaults={view === 'planung' ? { episode_number: nextEpisodeNumber(topics) } : undefined}
                  members={members}
                  approvals={approvals}
                  currentMemberId={currentMemberId}
                  onClose={() => { setSelectedId(null); setCreating(false); }}
                  onSaved={t => {
                    setTopics(list => (list.some(x => x.id === t.id) ? list.map(x => (x.id === t.id ? t : x)) : [t, ...list]));
                    setCreating(false);
                    setSelectedId(t.id);
                    // Ansicht wechseln, falls das Thema jetzt in einem anderen Reiter steht
                    setView(v => (v === 'alle' || v === viewOf(t) ? v : viewOf(t)));
                  }}
                  onDeleted={id => {
                    setTopics(list => list.filter(x => x.id !== id));
                    setApprovals(list => list.filter(a => a.topic_id !== id));
                    setSelectedId(null);
                  }}
                  onApprovalChanged={change => setApprovals(list => {
                    const rest = list.filter(a => !(a.topic_id === change.topic_id && a.member_id === change.member_id));
                    return 'removed' in change ? rest : [...rest, change];
                  })}
                />
              ) : (
                <div className="rounded-2xl border border-dashed border-white/15 p-10 text-center text-slate-400">
                  Thema links auswählen oder ein neues anlegen.
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
