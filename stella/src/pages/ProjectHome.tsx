import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { api } from '../api.ts';
import { errorText, statusClasses, useChannels, useLoad, useProject } from '../data.ts';
import { ChannelTag, ErrorText } from '../components/bits.tsx';
import { btnPrimary, btnSecondary, card, input } from '../ui.ts';
import { calendarMarks, type Publication } from '../../shared/media.ts';
import { POST_STATUSES, POST_STATUS_LABELS, PLATFORM_LABELS, boardColumns, type Channel, type Post, type PostStatus } from '../../shared/planning.ts';

// Kommandozentrale eines Projekts: Standard Kalender, ?view=board das Board.
// Ansicht, Monat (?m=JJJJ-MM) und Kanalfilter (?ch=) stecken in der URL und
// ueberleben das Neuladen (Spec 5.2).
export function ProjectHome() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const view = params.get('view') === 'board' ? 'board' : 'calendar';
  const channelFilter = params.get('ch') ?? '';
  const { project } = useProject(id);
  const { channels, colors } = useChannels(id);
  const [err, setErr] = useState('');

  const setParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value); else next.delete(key);
    setParams(next, { replace: true });
  };

  const newPost = async (scheduledAt: string | null) => {
    setErr('');
    try {
      const ch = channels.find((c) => c.id === channelFilter);
      const r = await api<{ post: Post }>(`/projects/${id}/posts`, {
        method: 'POST',
        body: { status: scheduledAt ? 'scheduled' : 'draft', scheduled_at: scheduledAt, channel_id: ch?.id ?? null },
      });
      navigate(`/p/${id}/beitrag/${r.post.id}`);
    } catch (e) {
      setErr(errorText(e, 'Anlegen fehlgeschlagen.'));
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{view === 'board' ? 'Board' : 'Kalender'}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <select className={`${input} w-auto`} aria-label="Kanal filtern" value={channelFilter} onChange={(e) => setParam('ch', e.target.value || null)}>
            <option value="">Alle Kanäle</option>
            {channels.map((c) => <option key={c.id} value={c.id}>{PLATFORM_LABELS[c.platform]}: {c.name}</option>)}
          </select>
          <button type="button" className={btnPrimary} onClick={() => void newPost(null)}><Plus className="h-4 w-4" aria-hidden /> Neuer Beitrag</button>
        </div>
      </div>
      <ErrorText text={err} />
      {view === 'board'
        ? <Board projectId={id!} approval={project?.approval_required ?? false} channelFilter={channelFilter} channels={channels} colors={colors} />
        : <Calendar projectId={id!} month={params.get('m')} setMonth={(m) => setParam('m', m)} channelFilter={channelFilter}
            channels={channels} colors={colors} onNew={(iso) => void newPost(iso)} />}
    </div>
  );
}

interface ViewProps {
  projectId: string;
  channelFilter: string;
  channels: Channel[];
  colors: Record<string, string>;
}

function postLabel(p: Post): string {
  return p.title || p.body.slice(0, 60) || 'Ohne Titel';
}

// --- Board -------------------------------------------------------------------

function Board({ projectId, approval, channelFilter, channels, colors }: ViewProps & { approval: boolean }) {
  const q = channelFilter ? `?channel_id=${channelFilter}` : '';
  const { data, error, reload } = useLoad<{ posts: Post[] }>(`/projects/${projectId}/posts${q}`);
  const [err, setErr] = useState('');
  const columns = boardColumns(approval);
  const posts = data?.posts ?? [];
  // Status ausserhalb der sichtbaren Spalten (Freigabekette spaeter ausgeschaltet)
  // bleiben unangetastet und stehen gesammelt am Ende.
  const others = posts.filter((p) => !columns.includes(p.status));

  const move = async (post: Post, status: PostStatus) => {
    setErr('');
    try {
      await api(`/projects/${projectId}/posts/${post.id}`, { method: 'PATCH', body: { status } });
      reload();
    } catch (e) {
      setErr(errorText(e, 'Ändern fehlgeschlagen.'));
    }
  };

  const column = (title: string, items: Post[]) => (
    <section key={title} className="rounded-2xl bg-card p-3 flex flex-col gap-2 min-w-[240px] w-[260px] shrink-0" aria-label={title}>
      <h2 className="font-semibold px-1">{title} <span className="text-muted-foreground font-normal">{items.length}</span></h2>
      {items.map((p) => (
        <article key={p.id} className="rounded-xl bg-page p-3 flex flex-col gap-2" data-testid="board-card">
          <Link to={`/p/${projectId}/beitrag/${p.id}`} className="font-medium hover:text-primary">{postLabel(p)}</Link>
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <ChannelTag platform={p.target_channel} color={p.channel_id ? colors[p.channel_id] : undefined} name={channels.find((c) => c.id === p.channel_id)?.name} />
            <span>{p.scheduled_at ? new Date(p.scheduled_at).toLocaleDateString('de-DE') : 'ohne Termin'}</span>
          </div>
          <select className={`${input} text-sm`} aria-label={`Status von ${postLabel(p)}`} value={p.status} onChange={(e) => void move(p, e.target.value as PostStatus)}>
            {POST_STATUSES.filter((s) => columns.includes(s) || s === p.status).map((s) => <option key={s} value={s}>{POST_STATUS_LABELS[s]}</option>)}
          </select>
        </article>
      ))}
    </section>
  );

  return (
    <div className="flex flex-col gap-2">
      <ErrorText text={error || err} />
      <div className="flex gap-3 overflow-x-auto pb-2">
        {columns.map((s) => column(POST_STATUS_LABELS[s], posts.filter((p) => p.status === s)))}
        {others.length > 0 && column('Andere Status', others)}
      </div>
    </div>
  );
}

// --- Kalender ----------------------------------------------------------------

const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

function parseMonth(m: string | null): { y: number; mo: number } {
  const now = new Date();
  const match = m?.match(/^(\d{4})-(\d{2})$/);
  if (match) {
    const mo = Number(match[2]) - 1;
    if (mo >= 0 && mo <= 11) return { y: Number(match[1]), mo };
  }
  return { y: now.getFullYear(), mo: now.getMonth() };
}

function monthKey(y: number, mo: number): string {
  const d = new Date(y, mo, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function dayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function Calendar({ projectId, month, setMonth, channelFilter, channels, colors, onNew }: ViewProps & {
  month: string | null;
  setMonth: (m: string) => void;
  onNew: (iso: string) => void;
}) {
  const { y, mo } = parseMonth(month);
  const first = new Date(y, mo, 1);
  // Raster beginnt am Montag vor dem Monatsersten
  const start = new Date(y, mo, 1 - ((first.getDay() + 6) % 7));
  const days = Array.from({ length: 42 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
  const from = days[0].toISOString();
  const to = new Date(days[41].getFullYear(), days[41].getMonth(), days[41].getDate() + 1).toISOString();
  const q = new URLSearchParams({ from, to });
  if (channelFilter) q.set('channel_id', channelFilter);
  const { data, error } = useLoad<{ posts: Post[] }>(`/projects/${projectId}/posts?${q}`);
  const pubs = useLoad<{ publications: Publication[] }>(`/projects/${projectId}/publications?${q}`);
  // Markierungen „wirklich gepostet“ nur aus dem Posting-Log (Spec 4.1).
  const marks = useMemo(() => calendarMarks(pubs.data?.publications ?? [], channels, colors), [pubs.data, channels, colors]);

  const byDay = useMemo(() => {
    const map = new Map<string, Post[]>();
    for (const p of data?.posts ?? []) {
      if (!p.scheduled_at) continue;
      const k = dayKey(new Date(p.scheduled_at));
      map.set(k, [...(map.get(k) ?? []), p]);
    }
    return map;
  }, [data]);

  const today = dayKey(new Date());
  const title = first.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });

  return (
    <section className={`${card} flex flex-col gap-3`} aria-label="Kalender">
      <div className="flex items-center justify-between gap-2">
        <button type="button" className={`${btnSecondary} w-11 px-0`} aria-label="Vorheriger Monat" onClick={() => setMonth(monthKey(y, mo - 1))}><ChevronLeft className="h-5 w-5" aria-hidden /></button>
        <h2 className="text-lg font-semibold capitalize" data-testid="calendar-title">{title}</h2>
        <button type="button" className={`${btnSecondary} w-11 px-0`} aria-label="Nächster Monat" onClick={() => setMonth(monthKey(y, mo + 1))}><ChevronRight className="h-5 w-5" aria-hidden /></button>
      </div>
      <ErrorText text={error || pubs.error} />
      <div className="grid grid-cols-7 gap-1 text-xs">
        {WEEKDAYS.map((w) => <div key={w} className="px-1 text-muted-foreground font-medium">{w}</div>)}
        {days.map((d) => {
          const k = dayKey(d);
          const items = byDay.get(k) ?? [];
          const dayMarks = marks.get(k) ?? [];
          const inMonth = d.getMonth() === mo;
          return (
            <div key={k} className={`group min-h-[88px] rounded-lg p-1 flex flex-col gap-1 ${inMonth ? 'bg-page' : 'bg-page/40 text-muted-foreground'}`} data-day={k}>
              <div className="flex items-center justify-between">
                <span className={`px-1 ${k === today ? 'rounded bg-primary text-primary-foreground font-semibold' : ''}`}>{d.getDate()}</span>
                <button type="button" aria-label={`Beitrag am ${d.toLocaleDateString('de-DE')} anlegen`}
                  className="min-h-0 h-6 w-6 rounded opacity-60 hover:opacity-100 hover:bg-muted flex items-center justify-center"
                  onClick={() => onNew(new Date(d.getFullYear(), d.getMonth(), d.getDate(), 10, 0).toISOString())}>
                  <Plus className="h-3.5 w-3.5" aria-hidden />
                </button>
              </div>
              {items.map((p) => (
                <Link key={p.id} to={`/p/${projectId}/beitrag/${p.id}`} data-testid="calendar-chip"
                  className={`rounded px-1 py-0.5 flex items-center gap-1 truncate ${statusClasses(p.status)}`} title={`${POST_STATUS_LABELS[p.status]}: ${postLabel(p)}`}>
                  <ChannelTag platform={p.target_channel} color={p.channel_id ? colors[p.channel_id] : undefined} name={channels.find((c) => c.id === p.channel_id)?.name} />
                  <span className="truncate">{postLabel(p)}</span>
                </Link>
              ))}
              {dayMarks.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {dayMarks.map((m) => (
                    <Link key={m.publication_id} to={`/p/${projectId}/beitrag/${m.post_id}`} data-testid="calendar-mark" title={m.label}
                      className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-1.5 py-0.5 font-mono">
                      <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: m.color ?? 'rgb(var(--muted-foreground))' }} aria-hidden />
                      {m.short} ✓
                    </Link>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <p className="text-xs text-muted-foreground">Chips zeigen geplante Beiträge in ihrer Statusfarbe. Runde Markierungen mit ✓ zeigen, was laut Posting-Log wirklich gepostet wurde (Kanalfarbe + Kürzel). Ein „Veröffentlicht“ ohne Markierung heißt: nicht als gepostet eingetragen.</p>
    </section>
  );
}
