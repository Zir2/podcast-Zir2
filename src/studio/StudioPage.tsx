import { PointerEvent, useEffect, useMemo, useState } from 'react';
import { Download, Plus, RotateCcw, Search, Trash2 } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import TopicEditor from './TopicEditor';
import ToastMessages from './steps/ToastMessages';
import { ArchiveEpisode, loadArchive, matchesAllTerms, parseSearchTerms, searchArchive } from './archive';
import { deleteTopic, download, loadStudio, setApproval, topicsToCsv, updateTopic } from './studioService';
import { useCurrentMemberId } from './useCurrentMember';
import { Page, PageHeader, Loading, Input, Button, Tabs, Badge, CountUp, EmptyState, MenuItem, MoreMenu, Slider, StatCard } from './ui';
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
import { confirmDialog } from './ui/confirm';
import { iconButtonClass } from './ui/styles';

type Tab = 'geplant' | 'ideen' | 'archiv' | 'abgelehnt';

const TABS: { key: Tab; label: string }[] = [
  { key: 'geplant', label: 'Geplant' },
  { key: 'ideen', label: 'Ideen' },
  { key: 'archiv', label: 'Archiv' },
  { key: 'abgelehnt', label: 'Abgelehnt' },
];

const EMPTY_TEXT: Record<Tab, string> = {
  geplant: 'Noch keine Folge geplant. Eine Idee wird geplant, sobald sie eine Folgennummer hat.',
  ideen: 'Keine offenen Ideen. Lege ein neues Thema an oder lass unter „Themen suchen“ welche vorschlagen.',
  archiv: 'Noch keine erschienenen Folgen.',
  abgelehnt: 'Keine abgelehnten Themen.',
};

/** Offene Themen mit Folgennummer sind geplant, ohne Nummer sind es Ideen. */
function tabOf(t: StudioTopic): Tab {
  const v = viewOf(t);
  if (v === 'archiv' || v === 'abgelehnt') return v;
  return t.episode_number !== null ? 'geplant' : 'ideen';
}

/** Folgen mit Nummer zuerst (aufsteigend), danach Ideen ohne Nummer, neueste oben. */
function compareThemen(a: StudioTopic, b: StudioTopic) {
  if (a.episode_number !== null && b.episode_number !== null) return a.episode_number - b.episode_number;
  if (a.episode_number !== null) return -1;
  if (b.episode_number !== null) return 1;
  return b.created_at.localeCompare(a.created_at);
}

const DOT: Record<ApprovalColor, string> = {
  gruen: 'bg-studio-ok',
  gelb: 'bg-studio-wait',
  rot: 'bg-studio-danger',
};

function formatDate(d: string | null) {
  if (!d) return '–';
  const [y, m, day] = d.split('-');
  return `${day}.${m}.${y}`;
}

/** Innerhalb eines Jahres genügt „05.01.“, sonst mit Jahreszahl */
function shortDate(d: string | null) {
  const full = formatDate(d);
  return d && d.startsWith(String(new Date().getFullYear())) ? full.slice(0, 6) : full.replace(/\.\d\d(\d\d)$/, '.$1');
}

export default function StudioPage() {
  const navigate = useNavigate();
  const [topics, setTopics] = useState<StudioTopic[]>([]);
  const [members, setMembers] = useState<StudioMember[]>([]);
  const [approvals, setApprovals] = useState<StudioApproval[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<Tab>('geplant');
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  // Fläche unter der Maus: gleitet von Zeile zu Zeile
  const [hover, setHover] = useState<{ box: { x: number; y: number; width: number; height: number } | null; moving: boolean }>({ box: null, moving: false });
  const followRow = (e: PointerEvent) => {
    const row = e.pointerType === 'mouse' && (e.target as HTMLElement).closest('li');
    if (!row) return;
    const box = { x: row.offsetLeft, y: row.offsetTop + 4, width: row.offsetWidth, height: row.offsetHeight - 8 };
    setHover(h => (h.box?.y === box.y ? h : { box, moving: h.box !== null }));
  };
  const clearRow = () => setHover({ box: null, moving: false });
  useEffect(clearRow, [view, query]);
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
          : view === 'geplant' || view === 'ideen'
            ? compareThemen(a, b)
            : (b.episode_number ?? -1) - (a.episode_number ?? -1) || a.title.localeCompare(b.title),
      );
  }, [topics, view, query, searching, transcriptHits, hitRank]);

  // Erschienene Folgen mit Treffer, zu denen es im Studio kein Thema gibt
  const archiveOnly = useMemo(() => {
    const known = new Set(topics.filter(t => t.status === 'veroeffentlicht').map(t => t.episode_number));
    return (archive ?? []).filter(e => transcriptHits.has(e.number) && !known.has(e.number));
  }, [archive, topics, transcriptHits]);

  const counts = useMemo(() => {
    const c: Record<Tab, number> = { geplant: 0, ideen: 0, archiv: 0, abgelehnt: 0 };
    for (const t of topics) c[tabOf(t)] += 1;
    return c;
  }, [topics]);

  // Nächste Termine für die Karten oben
  const nextDate = (field: 'recording_date' | 'publish_date') => {
    const today = new Date().toLocaleDateString('sv-SE');
    return topics
      .filter(t => (t[field] ?? '') >= today && t.episode_number !== null && !['abgelehnt', 'veroeffentlicht'].includes(t.status))
      .sort((a, b) => a[field]!.localeCompare(b[field]!))[0];
  };
  const dateCard = (tint: 'pink' | 'yellow', label: (nr: number | null) => string, field: 'recording_date' | 'publish_date') => {
    const t = nextDate(field);
    const days = t ? Math.round((Date.parse(t[field]!) - Date.parse(new Date().toLocaleDateString('sv-SE'))) / 86_400_000) : 0;
    const when = days === 0 ? 'heute' : days === 1 ? 'morgen' : `in ${days} Tagen`;
    return (
      <StatCard tint={tint} label={label(t?.episode_number ?? null)} value={t ? formatDate(t[field]).slice(0, 6) : '–'}
        hint={t ? when : 'kein Termin'}
        onClick={t && (() => navigate(`/admin/studio/folge/${t.id}`))} />
    );
  };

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

  const showDates = searching || view !== 'ideen';
  const showApprovals = searching || view !== 'archiv';

  const renderApprovals = (t: StudioTopic) => {
    if (t.status === 'veroeffentlicht') return null;
    if (t.status === 'abgelehnt') return <Badge tone="danger">Abgelehnt</Badge>;
    const summary = summarizeApprovals(t.id, members, approvals);
    if (summary === 'freigegeben') return <Badge tone="ok">Freigegeben</Badge>;
    if (!approvals.some(a => a.topic_id === t.id)) return <Badge tone="wait">Freigabe offen</Badge>;
    return (
      <span className="flex gap-2.5">
        {members.map(m => {
          const a = approvals.find(x => x.topic_id === t.id && x.member_id === m.id);
          const text = `${m.name}: ${a ? COLOR_LABELS[a.color] : 'noch offen'}`;
          return (
            <span key={m.id} title={text} className="flex items-center gap-1.5 text-xs text-studio-muted">
              <span className={`h-2 w-2 rounded-full ${a ? DOT[a.color] : 'border border-studio-muted'}`} aria-hidden />
              <span aria-hidden>{m.name.charAt(0)}</span>
              <span className="sr-only">{text}</span>
            </span>
          );
        })}
      </span>
    );
  };

  const renderTopic = (t: StudioTopic) => {
    const published = t.status === 'veroeffentlicht';
    const hit = searching && t.episode_number !== null ? transcriptHits.get(t.episode_number) : undefined;
    // Schmale Ansicht: Termine stehen als Zeile unter dem Titel statt in Spalten
    const dates = [
      !published && t.recording_date && `Aufnahme ${formatDate(t.recording_date)}`,
      t.publish_date && `${published ? 'erschienen' : 'erscheint'} ${formatDate(t.publish_date)}`,
    ].filter(Boolean).join(' · ');
    // „Vorschlag“ ist der Normalfall und steht deshalb nicht in jeder Zeile
    const extra = [
      t.status !== 'vorschlag' && !published && t.status !== 'abgelehnt' && STATUS_LABELS[t.status],
      published && searching && STATUS_LABELS[t.status],
      t.source === 'ki' && 'Vorschlag der KI',
      t.views_first_7_days !== null && `${t.views_first_7_days} Abrufe in 7 Tagen`,
    ].filter(Boolean).join(' · ');
    const menu: MenuItem[] = [];
    if (t.status === 'abgelehnt') menu.push({ label: 'Wieder aufnehmen', icon: RotateCcw, onSelect: () => reactivate(t) });
    if (!published) menu.push({ label: 'Löschen …', icon: Trash2, danger: true, onSelect: () => removeTopic(t) });

    return (
      <li key={t.id} className="relative flex items-center gap-1 border-b border-studio-line last:border-b-0">
        <Link to={`/admin/studio/folge/${t.id}`}
          className="group flex min-w-0 flex-1 items-start gap-4 rounded-surface px-3 py-4 outline-offset-[-2px] lg:items-center">
          <span className="flex h-9 w-10 shrink-0 items-center justify-center rounded-control bg-studio-tint-blue text-sm font-semibold tabular-nums text-studio-tint-blue-ink">{t.episode_number ?? '–'}</span>
          <div className="min-w-0 flex-1">
            <p className="text-pretty text-[15px] font-medium leading-6">{t.title}</p>
            {extra && <p className="mt-1 text-sm leading-5 text-studio-muted">{extra}</p>}
            {dates && <p className="mt-1 text-sm leading-5 text-studio-muted lg:hidden">{dates}</p>}
            {hit && <p className="mt-1 line-clamp-2 text-xs text-studio-muted" data-testid="transcript-hit">Im Transkript: {hit}</p>}
            {!published && <div className="mt-3 lg:hidden">{renderApprovals(t)}</div>}
          </div>
          {showDates && (
            <>
              <span className="hidden w-[4.5rem] shrink-0 text-sm tabular-nums text-studio-muted lg:block">{published ? '' : shortDate(t.recording_date)}</span>
              <span className="hidden w-[4.5rem] shrink-0 text-sm tabular-nums text-studio-muted lg:block">{shortDate(t.publish_date)}</span>
            </>
          )}
          {showApprovals && <span className="hidden w-28 shrink-0 lg:block">{renderApprovals(t)}</span>}
        </Link>
        {/* Ideen: Löschen direkt sichtbar, beim Aussortieren braucht man es ständig */}
        {tabOf(t) === 'ideen' ? (
          <span className="flex w-11 shrink-0 justify-center md:w-10">
            <button type="button" className={iconButtonClass(true)} aria-label={`„${t.title}“ löschen`} title="Löschen" onClick={() => removeTopic(t)}>
              <Trash2 className="h-4 w-4" aria-hidden />
            </button>
          </span>
        ) : menu.length > 0 ? <MoreMenu label={`Aktionen für „${t.title}“`} items={menu} /> : showApprovals && <span className="w-11 shrink-0 md:w-10" />}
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
    if (!(await confirmDialog(warning))) return;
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
    <Page>
      <PageHeader
        title="Redaktionsplan"
        actions={<>
          <Button variant="primary" icon={Plus} onClick={() => setCreating(c => !c)}>Neues Thema</Button>
          <MoreMenu label="Weitere Aktionen" items={[{ label: 'Als Tabelle (CSV) laden', icon: Download, onSelect: handleCsv }]} />
        </>}
      />

      <ToastMessages error={error} notice={null} />

      {!loading && (
        <div className="grid grid-cols-4 gap-2 lg:gap-4">
          <StatCard tint="blue" label="Geplant" value={<CountUp value={counts.geplant} />} hint="Folgen mit Nummer" onClick={() => { setView('geplant'); setQuery(''); }} />
          <StatCard tint="green" label="Ideen" value={<CountUp value={counts.ideen} />} hint="im Vorrat" onClick={() => { setView('ideen'); setQuery(''); }} />
          {dateCard('pink', nr => (nr === null ? 'Aufnahme' : `Aufnahme #${nr}`), 'recording_date')}
          {dateCard('yellow', nr => (nr === null ? 'Erscheint' : `Erscheint #${nr}`), 'publish_date')}
        </div>
      )}

      {creating && (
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
      )}

      <div className="space-y-4 rounded-surface border border-studio-line bg-studio-panel p-3 md:p-5">
      <div className="flex flex-col-reverse gap-3 lg:flex-row lg:items-center lg:justify-between lg:gap-8">
        <div className="min-w-0">
          <Tabs label="Themen filtern" active={searching ? null : view}
            items={TABS.map(t => ({ ...t, count: loading ? undefined : counts[t.key] }))}
            onChange={k => { setView(k); setQuery(''); }} />
        </div>
        <label className="relative block lg:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-studio-muted" aria-hidden />
          <Input value={query} onChange={e => setQuery(e.target.value)} placeholder="Alle Themen durchsuchen" aria-label="Alle Themen durchsuchen" className="pl-9" />
        </label>
      </div>

      {loading ? <Loading /> : (
        <div>
          {visible.length > 0 && (
            <div aria-hidden className="hidden items-center gap-1 text-sm font-medium text-studio-muted lg:flex">
              <div className="flex flex-1 gap-4 px-3 pb-1 pt-2">
                <span className="w-10">Nr.</span>
                <span className="flex-1">Thema</span>
                {showDates && <><span className="w-[4.5rem]">{view === 'archiv' && !searching ? '' : 'Aufnahme'}</span><span className="w-[4.5rem]">Erscheint</span></>}
                {showApprovals && <span className="w-28">Freigabe</span>}
              </div>
              {showApprovals && <span className="w-10" />}
            </div>
          )}
          <div className="relative" onPointerOver={followRow} onPointerLeave={clearRow}>
          <Slider box={hover.box} moving={hover.moving} className="rounded-surface bg-studio-page" />
          <ul key={searching ? 'suche' : view} className="studio-rise lg:border-t lg:border-studio-line" data-testid="topic-list">
            {visible.length === 0 && archiveOnly.length === 0 && (
              <li><EmptyState>{searching ? `Nichts gefunden zu „${query.trim()}“.` : EMPTY_TEXT[view]}</EmptyState></li>
            )}
            {visible.map(renderTopic)}
            {archiveOnly.map(e => (
              <li key={`archiv-${e.number}`} className="border-b border-studio-line">
                <a href={`/episode/${e.number}`} target="_blank" rel="noreferrer"
                  className="flex items-start gap-3 rounded-control px-2 py-3 outline-offset-[-2px] transition-colors hover:bg-studio-page">
                  <span className="flex h-9 w-10 shrink-0 items-center justify-center rounded-control bg-studio-field text-sm font-semibold tabular-nums text-studio-muted">{e.number}</span>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium leading-snug">{e.title}</p>
                    <p className="mt-0.5 text-xs text-studio-muted">Erschienene Folge (ohne Studio-Eintrag)</p>
                    <p className="mt-1 line-clamp-2 text-xs text-studio-muted">Im Transkript: {transcriptHits.get(e.number)}</p>
                  </div>
                </a>
              </li>
            ))}
          </ul>
          </div>
        </div>
      )}
      </div>
    </Page>
  );
}
