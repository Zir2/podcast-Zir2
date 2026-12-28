import { Fragment, useEffect, useMemo, useState } from 'react';
import { ChevronRight, Download, Loader2, Plus, RotateCcw, Search, Sparkles, Trash2 } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import TopicEditor from './TopicEditor';
import { ArchiveEpisode, loadArchive, matchesAllTerms, parseSearchTerms, searchArchive } from './archive';
import { deleteTopic, download, loadStudio, setApproval, topicsToCsv, updateTopic } from './studioService';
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
  viewOf,
} from './types';

/** Geplante Folgen und Ideen stehen gemeinsam unter „Themenideen“ – ohne eigenen Planungs-Reiter. */
type Tab = 'themen' | 'archiv' | 'abgelehnt';

const TABS: { key: Tab; label: string }[] = [
  { key: 'themen', label: 'Themenideen' },
  { key: 'archiv', label: 'Archiv' },
  { key: 'abgelehnt', label: 'Abgelehnt' },
];

function tabOf(t: StudioTopic): Tab {
  const v = viewOf(t);
  return v === 'archiv' || v === 'abgelehnt' ? v : 'themen';
}

/** Folgen mit Nummer zuerst (aufsteigend), danach Ideen ohne Nummer, neueste oben. */
function compareThemen(a: StudioTopic, b: StudioTopic) {
  if (a.episode_number !== null && b.episode_number !== null) return a.episode_number - b.episode_number;
  if (a.episode_number !== null) return -1;
  if (b.episode_number !== null) return 1;
  return b.created_at.localeCompare(a.created_at);
}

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
  const navigate = useNavigate();
  const [topics, setTopics] = useState<StudioTopic[]>([]);
  const [members, setMembers] = useState<StudioMember[]>([]);
  const [approvals, setApprovals] = useState<StudioApproval[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<Tab>('themen');
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  // Archiv mit Transkripten, erst beim ersten Suchen geladen
  const [archive, setArchive] = useState<ArchiveEpisode[] | null>(null);
  const searching = query.trim().length > 0;
  useEffect(() => {
    if (!searching || archive) return;
    loadArchive().then(setArchive).catch(() => setArchive([]));
  }, [searching, archive]);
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

  // Treffer in Transkripten, Beschreibungen und Links erschienener Folgen: Folgennummer -> Fundstelle
  const archiveHits = useMemo(
    () => (searching && archive ? searchArchive(archive, query, 1) : []),
    [archive, query, searching],
  );
  const transcriptHits = useMemo(() => new Map(archiveHits.map(h => [h.episode.number, h.snippets[0] ?? ''])), [archiveHits]);
  // Rang nach Häufigkeit (searchArchive liefert schon sortiert)
  const hitRank = useMemo(() => new Map(archiveHits.map((h, i) => [h.episode.number, i])), [archiveHits]);

  const visible = useMemo(() => {
    const terms = parseSearchTerms(query);
    const rank = (t: StudioTopic) =>
      matchesAllTerms([t.title, t.summary, t.notes].filter(Boolean).join('\n'), terms)
        ? -1 // Treffer im Thema selbst zuerst
        : t.episode_number !== null ? hitRank.get(t.episode_number) ?? Number.MAX_SAFE_INTEGER : Number.MAX_SAFE_INTEGER;
    // Beim Suchen über alle Reiter hinweg, damit nichts versteckt bleibt
    return topics
      .filter(t => (searching ? true : tabOf(t) === view))
      .filter(t => !searching
        || matchesAllTerms([t.title, t.summary, t.notes].filter(Boolean).join('\n'), terms)
        || (t.episode_number !== null && t.status === 'veroeffentlicht' && transcriptHits.has(t.episode_number)))
      .sort((a, b) =>
        searching
          ? rank(a) - rank(b) || (b.episode_number ?? -1) - (a.episode_number ?? -1)
          : view === 'themen'
            ? compareThemen(a, b)
            : (b.episode_number ?? -1) - (a.episode_number ?? -1) || a.title.localeCompare(b.title),
      );
  }, [topics, view, query, searching, transcriptHits, hitRank]);

  // Erschienene Folgen mit Treffer, zu denen es im Studio kein Thema gibt
  const archiveOnly = useMemo(() => {
    const known = new Set(topics.filter(t => t.status === 'veroeffentlicht').map(t => t.episode_number));
    return (archive ?? []).filter(e => transcriptHits.has(e.number) && !known.has(e.number));
  }, [archive, topics, transcriptHits]);

  // Unter „Themenideen“: geplante Folgen (mit Nummer) und Ideen getrennt, beim Suchen eine Liste
  const groups = useMemo(() => {
    if (view !== 'themen' || query.trim()) return [{ title: '', items: visible }];
    return [
      { title: 'Geplante Folgen', items: visible.filter(t => t.episode_number !== null) },
      { title: 'Ideen', items: visible.filter(t => t.episode_number === null) },
    ].filter(g => g.items.length > 0);
  }, [visible, view, query]);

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

  const reactivate = async (t: StudioTopic) => {
    setError(null);
    try {
      const saved = await updateTopic(t.id, { ...toDraft(t), status: 'angenommen' });
      setTopics(list => list.map(x => (x.id === saved.id ? saved : x)));
      if (currentMemberId) {
        const a = await setApproval(t.id, currentMemberId, 'gruen', '');
        setApprovals(list => [...list.filter(x => !(x.topic_id === t.id && x.member_id === currentMemberId)), a]);
      }
    } catch (e) {
      setError((e as Error)?.message ?? 'Wieder aufnehmen fehlgeschlagen');
    }
  };

  const renderTopic = (t: StudioTopic) => {
    const summary = summarizeApprovals(t.id, members, approvals);
    return (
      <li key={t.id}>
        <div className="flex h-full items-center gap-3 rounded-xl border border-white/10 bg-slate-900/60 px-4 py-3 transition-colors hover:border-cyan-400/60">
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
              {searching && t.episode_number !== null && transcriptHits.get(t.episode_number) && (
                <p className="mt-1.5 line-clamp-2 text-xs italic text-cyan-200/80" data-testid="transcript-hit">
                  Im Transkript: {transcriptHits.get(t.episode_number)}
                </p>
              )}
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
          {t.status !== 'veroeffentlicht' && (
            <button
              type="button"
              onClick={() => removeTopic(t)}
              aria-label={`„${t.title}“ löschen`}
              title="Löschen (kann später wieder vorgeschlagen werden)"
              className="shrink-0 flex h-11 w-11 items-center justify-center rounded-lg text-slate-500 hover:bg-rose-500/10 hover:text-rose-300"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
          {t.status === 'abgelehnt' && (
            <button
              type="button"
              onClick={() => reactivate(t)}
              title="Wieder in die Themenideen aufnehmen"
              className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-emerald-400/40 px-2.5 py-1.5 text-xs text-emerald-200 hover:bg-emerald-400/10"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Wieder aufnehmen
            </button>
          )}
        </div>
      </li>
    );
  };
  /**
   * Endgültig löschen (kein Sperren): Der Themenfinder kennt das Thema danach nicht mehr
   * und darf es später wieder vorschlagen.
   */
  const removeTopic = async (t: StudioTopic) => {
    const warning = t.episode_number !== null
      ? `Folge #${t.episode_number} „${t.title}“ löschen? Vorbereitung, Transkript, Shownotes und Clips dieser Folge gehen dabei mit verloren.`
      : `Themenidee „${t.title}“ löschen? Sie kann später wieder vorgeschlagen werden.`;
    if (!window.confirm(warning)) return;
    setError(null);
    try {
      await deleteTopic(t.id);
      setTopics(list => list.filter(x => x.id !== t.id));
      setApprovals(list => list.filter(a => a.topic_id !== t.id));
    } catch (e) {
      setError((e as Error)?.message ?? 'Löschen fehlgeschlagen');
    }
  };

  const handleCsv = () => {
    const stamp = new Date().toISOString().slice(0, 10);
    download(`redaktionsplan-${stamp}.csv`, topicsToCsv(topics), 'text/csv;charset=utf-8');
  };

  return (
    <div className="min-h-screen bg-page-bg text-white">
      <main className="w-full px-4 md:px-8 py-8">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
          <div>
            <h1 className="text-3xl font-bold">Redaktionsplan</h1>
            <p className="text-slate-400 mt-1">Thema anklicken, um die Folge Schritt für Schritt vorzubereiten.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={() => setCreating(c => !c)}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 font-medium text-slate-900 hover:bg-cyan-400">
              <Plus className="h-4 w-4" /> Neues Thema
            </button>
            <Link to="/admin/studio/themenfinder"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-cyan-400/50 px-4 py-2 text-cyan-200 hover:bg-cyan-400/10">
              <Sparkles className="h-4 w-4" /> Themen suchen
            </Link>
            <button onClick={handleCsv} title="Redaktionsplan als Tabelle (CSV) herunterladen"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-slate-200 hover:bg-white/5">
              <Download className="h-4 w-4" /> <span className="hidden sm:inline">CSV</span>
            </button>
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
                            onClose={() => setCreating(false)}
              onSaved={t => navigate(`/admin/studio/folge/${t.id}?schritt=thema`)}
              onDeleted={() => setCreating(false)}
              onApprovalChanged={() => undefined}
            />
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 mb-4">
          {TABS.map(v => (
            <button key={v.key} onClick={() => { setView(v.key); setQuery(''); }}
              className={`min-h-[40px] rounded-full px-4 text-sm ${view === v.key && !query ? 'bg-white text-slate-900' : 'bg-white/5 text-slate-300 hover:bg-white/10'}`}>
              {v.label}
            </button>
          ))}
          <label className="relative ml-auto w-full sm:w-64">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
            <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Alle Themen durchsuchen"
              className="w-full min-h-[44px] rounded-lg bg-slate-800/80 border border-white/10 pl-9 pr-3 py-2 text-sm focus:outline-none focus:border-cyan-400" />
          </label>
        </div>

        {loading ? (
          <div className="flex justify-center py-20"><Loader2 className="h-10 w-10 animate-spin text-cyan-400" /></div>
        ) : (
          <ul className="grid gap-2 xl:grid-cols-2 min-[1900px]:grid-cols-3" data-testid="topic-list">
            {visible.length === 0 && archiveOnly.length === 0 && <li className="col-span-full text-slate-400 py-8 text-center">Keine Einträge.</li>}
            {groups.map(g => (
              <Fragment key={g.title || 'alle'}>
                {g.title && (
                  <li className="col-span-full pt-4 first:pt-0">
                    <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      {g.title} <span className="text-slate-600">({g.items.length})</span>
                    </h2>
                  </li>
                )}
                {g.items.map(renderTopic)}
              </Fragment>
            ))}
            {archiveOnly.map(e => (
              <li key={`archiv-${e.number}`}>
                <a href={`/episode/${e.number}`} target="_blank" rel="noreferrer"
                  className="flex h-full items-start gap-3 rounded-xl border border-white/10 bg-slate-900/40 px-4 py-3 hover:border-cyan-400/60">
                  <span className="text-slate-500 font-mono text-sm w-9 shrink-0 pt-0.5">#{e.number}</span>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-white leading-snug">{e.title}</p>
                    <p className="text-xs text-slate-400 mt-1">Erschienene Folge (ohne Studio-Eintrag)</p>
                    <p className="mt-1.5 line-clamp-2 text-xs italic text-cyan-200/80">Im Transkript: {transcriptHits.get(e.number)}</p>
                  </div>
                </a>
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
