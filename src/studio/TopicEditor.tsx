import { useEffect, useState } from 'react';
import { Check, ClipboardCopy, Loader2, Mic, Package, Save, Trash2, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  ApprovalColor,
  COLOR_LABELS,
  FIELD_LABELS,
  HistoryEntry,
  STATUS_LABELS,
  StudioApproval,
  StudioMember,
  StudioTopic,
  TopicDraft,
  TopicStatus, approvalForStatus, allRejected } from './types';
import { buildNotebookPrompt } from './prompt';
import DuplicateCheck from './DuplicateCheck';
import { clearApproval, createTopic, deleteTopic, loadHistory, setApproval, updateTopic } from './studioService';

const EMPTY: TopicDraft = {
  episode_number: null,
  title: '',
  status: 'vorschlag',
  recording_date: null,
  publish_date: null,
  summary: null,
  notes: null,
  duration_minutes: null,
  transcript_state: null,
  views_first_7_days: null,
};

const COLOR_CLASSES: Record<ApprovalColor, string> = {
  gruen: 'bg-emerald-500 text-slate-900',
  gelb: 'bg-amber-400 text-slate-900',
  rot: 'bg-rose-500 text-white',
};

interface Props {
  topic: StudioTopic | null; // null = neues Thema
  /** Erschienene Folgen, für den NotebookLM-Prompt (Dopplungen vermeiden) */
  archive?: StudioTopic[];
  /** Vorbelegung für ein neues Thema, z. B. nächste freie Folgennummer in der Planung */
  newDefaults?: Partial<TopicDraft>;
  members: StudioMember[];
  approvals: StudioApproval[];
  currentMemberId: string | null;
  onSaved: (topic: StudioTopic) => void;
  onDeleted: (id: string) => void;
  onApprovalChanged: (approval: StudioApproval | { topic_id: string; member_id: string; removed: true }) => void;
  onClose: () => void;
}

function toDraft(t: StudioTopic | null): TopicDraft {
  if (!t) return { ...EMPTY };
  // Felder entfernen, die nur die Datenbank setzt (ohne ungenutzte Variablen fuer ESLint)
  const rest: Partial<StudioTopic> = { ...t };
  for (const key of ['id', 'source', 'created_at', 'updated_at', 'updated_by_email'] as const) delete rest[key];
  return rest as TopicDraft;
}

function errorText(e: unknown): string {
  if (e && typeof e === 'object' && 'message' in e) return String((e as { message: string }).message);
  return 'Unbekannter Fehler';
}

export default function TopicEditor(props: Props) {
  const { topic, members, approvals, currentMemberId } = props;
  const initialDraft = () => (topic ? toDraft(topic) : { ...EMPTY, ...props.newDefaults });
  const [draft, setDraft] = useState<TopicDraft>(initialDraft);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [comment, setComment] = useState('');
  const [copied, setCopied] = useState(false);

  // Nutzt den aktuellen Entwurf, also auch noch nicht gespeicherte Änderungen
  const copyPrompt = async () => {
    const text = buildNotebookPrompt(draft, props.archive ?? []);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setError('Kopieren nicht möglich. Bitte im Browser die Zwischenablage erlauben.');
    }
  };

  const myApproval = topic && currentMemberId
    ? approvals.find(a => a.topic_id === topic.id && a.member_id === currentMemberId)
    : undefined;

  useEffect(() => {
    setDraft(initialDraft());
    setError(null);
    setComment(myApproval?.comment ?? '');
    if (topic) loadHistory(topic.id).then(setHistory).catch(() => setHistory([]));
    else setHistory([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topic?.id]);

  const set = <K extends keyof TopicDraft>(key: K, value: TopicDraft[K]) =>
    setDraft(d => ({ ...d, [key]: value }));

  const numberOrNull = (v: string) => (v.trim() === '' ? null : Math.max(0, parseInt(v, 10) || 0));

  const save = async () => {
    if (!draft.title.trim()) {
      setError('Bitte einen Titel eingeben.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const saved = topic ? await updateTopic(topic.id, draft) : await createTopic(draft);
      props.onSaved(saved);
      // Statuswechsel auf Abgelehnt/Angenommen setzt die eigene Freigabe mit
      const autoColor = approvalForStatus(saved.status);
      if (autoColor && currentMemberId && topic?.status !== saved.status && myApproval?.color !== autoColor) {
        const note = autoColor === 'rot' ? comment.trim() || 'Thema abgelehnt' : comment;
        props.onApprovalChanged(await setApproval(saved.id, currentMemberId, autoColor, note));
      }
      setHistory(await loadHistory(saved.id).catch(() => []));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!topic) return;
    if (!window.confirm(`„${topic.title}“ wirklich löschen? Das lässt sich nicht rückgängig machen.`)) return;
    try {
      await deleteTopic(topic.id);
      props.onDeleted(topic.id);
    } catch (e) {
      setError(errorText(e));
    }
  };

  const approve = async (color: ApprovalColor) => {
    if (!topic || !currentMemberId) return;
    if (color !== 'gruen' && !comment.trim()) {
      setError('Bei Gelb oder Rot bitte kurz schreiben, was stört.');
      return;
    }
    setError(null);
    try {
      const a = await setApproval(topic.id, currentMemberId, color, comment);
      props.onApprovalChanged(a);
      // Stehen danach alle auf Rot, wandert das Thema automatisch nach "Abgelehnt"
      const after = [...approvals.filter(x => !(x.topic_id === topic.id && x.member_id === currentMemberId)), a];
      if (topic.status !== 'abgelehnt' && topic.status !== 'veroeffentlicht' && allRejected(topic.id, members, after)) {
        const saved = await updateTopic(topic.id, { ...toDraft(topic), status: 'abgelehnt' });
        props.onSaved(saved);
        set('status', 'abgelehnt');
      }
      setHistory(await loadHistory(topic.id).catch(() => []));
    } catch (e) {
      setError(errorText(e));
    }
  };

  const resetApproval = async () => {
    if (!topic || !currentMemberId) return;
    try {
      await clearApproval(topic.id, currentMemberId);
      props.onApprovalChanged({ topic_id: topic.id, member_id: currentMemberId, removed: true });
      setComment('');
    } catch (e) {
      setError(errorText(e));
    }
  };

  const input = 'w-full rounded-lg bg-slate-800/80 border border-white/10 px-3 py-2 text-white focus:outline-none focus:border-cyan-400';
  const label = 'block text-xs uppercase tracking-wide text-slate-400 mb-1';

  return (
    <div className="rounded-2xl border border-white/10 bg-slate-900/80 p-5 md:p-6" data-testid="topic-editor">
      <div className="flex flex-wrap items-start justify-between gap-2 mb-5">
        <h2 className="text-xl font-semibold text-white">{topic ? 'Thema bearbeiten' : 'Neues Thema'}</h2>
        <button onClick={copyPrompt} type="button" title="Prompt für NotebookLM in die Zwischenablage kopieren"
          className="ml-auto inline-flex items-center gap-2 rounded-lg border border-white/15 px-3 py-1.5 text-sm text-slate-200 hover:bg-white/5">
          {copied ? <Check className="h-4 w-4 text-emerald-400" /> : <ClipboardCopy className="h-4 w-4" />}
          {copied ? 'Kopiert' : 'NotebookLM-Prompt'}
        </button>
        {topic && (
          <Link to={`/admin/studio/paket/${topic.id}`}
            className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-3 py-1.5 text-sm font-medium text-slate-900 hover:bg-cyan-400">
            <Package className="h-4 w-4" /> Folgen-Paket
          </Link>
        )}
        {topic && (
          <Link to={`/admin/studio/aufnahme/${topic.id}`}
            className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-3 py-1.5 text-sm text-slate-200 hover:bg-white/5">
            <Mic className="h-4 w-4" /> Nach der Aufnahme
          </Link>
        )}
        <button onClick={props.onClose} className="text-slate-400 hover:text-white" aria-label="Schließen">
          <X className="h-5 w-5" />
        </button>
      </div>

      {error && <p className="mb-4 rounded-lg bg-rose-500/15 border border-rose-500/40 px-3 py-2 text-rose-200 text-sm">{error}</p>}

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="sm:col-span-1">
          <label className={label} htmlFor="f-nr">Nummer</label>
          <input id="f-nr" className={input} inputMode="numeric" value={draft.episode_number ?? ''}
            onChange={e => set('episode_number', numberOrNull(e.target.value))} />
        </div>
        <div className="sm:col-span-3">
          <label className={label} htmlFor="f-title">Titel</label>
          <input id="f-title" className={input} value={draft.title} onChange={e => set('title', e.target.value)} />
        </div>
        <div>
          <label className={label} htmlFor="f-status">Status</label>
          <select id="f-status" className={input} value={draft.status}
            onChange={e => set('status', e.target.value as TopicStatus)}>
            {Object.entries(STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
        <div>
          <label className={label} htmlFor="f-rec">Aufnahme</label>
          <input id="f-rec" type="date" className={input} value={draft.recording_date ?? ''}
            onChange={e => set('recording_date', e.target.value || null)} />
        </div>
        <div>
          <label className={label} htmlFor="f-pub">Veröffentlichung</label>
          <input id="f-pub" type="date" className={input} value={draft.publish_date ?? ''}
            onChange={e => set('publish_date', e.target.value || null)} />
        </div>
        <div>
          <label className={label} htmlFor="f-views">Abrufe erste 7 Tage</label>
          <input id="f-views" className={input} inputMode="numeric" value={draft.views_first_7_days ?? ''}
            onChange={e => set('views_first_7_days', numberOrNull(e.target.value))} />
        </div>
        <div className="sm:col-span-4">
          <label className={label} htmlFor="f-summary">Worum es geht</label>
          <textarea id="f-summary" rows={2} className={input} value={draft.summary ?? ''}
            onChange={e => set('summary', e.target.value)} />
        </div>
        <div className="sm:col-span-4">
          <label className={label} htmlFor="f-notes">Recherche-Notizen</label>
          <textarea id="f-notes" rows={5} className={input} value={draft.notes ?? ''}
            onChange={e => set('notes', e.target.value)} />
        </div>
        {draft.status !== 'veroeffentlicht' && (
          <div className="sm:col-span-4">
            <DuplicateCheck text={`${draft.title}\n${draft.summary ?? ''}\n${draft.notes ?? ''}`} exclude={draft.episode_number} />
          </div>
        )}
        <div>
          <label className={label} htmlFor="f-min">Minuten</label>
          <input id="f-min" className={input} inputMode="numeric" value={draft.duration_minutes ?? ''}
            onChange={e => set('duration_minutes', numberOrNull(e.target.value))} />
        </div>
        <div className="sm:col-span-3">
          <label className={label} htmlFor="f-tr">Transkript</label>
          <input id="f-tr" className={input} value={draft.transcript_state ?? ''}
            onChange={e => set('transcript_state', e.target.value)} />
        </div>
      </div>

      <div className="mt-5 flex flex-wrap gap-3">
        <button onClick={save} disabled={saving}
          className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 font-medium text-slate-900 hover:bg-cyan-400 disabled:opacity-60">
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Speichern
        </button>
        {topic && (
          <button onClick={remove}
            className="inline-flex items-center gap-2 rounded-lg border border-rose-500/50 px-4 py-2 text-rose-300 hover:bg-rose-500/10">
            <Trash2 className="h-4 w-4" /> Löschen
          </button>
        )}
      </div>

      {topic && (
        <section className="mt-8 border-t border-white/10 pt-6">
          <h3 className="text-lg font-semibold text-white mb-3">Freigabe</h3>
          <div className="grid gap-3 sm:grid-cols-2 mb-4">
            {members.map(m => {
              const a = approvals.find(x => x.topic_id === topic.id && x.member_id === m.id);
              return (
                <div key={m.id} className="rounded-lg border border-white/10 p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-white font-medium">{m.name}</span>
                    {a
                      ? <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${COLOR_CLASSES[a.color]}`}>{COLOR_LABELS[a.color]}</span>
                      : <span className="text-xs text-slate-400">noch offen</span>}
                  </div>
                  {a?.comment && <p className="mt-2 text-sm text-slate-300">{a.comment}</p>}
                </div>
              );
            })}
          </div>

          {currentMemberId ? (
            <div className="rounded-lg bg-slate-800/50 p-3">
              <label className={label} htmlFor="f-comment">Dein Kommentar (bei Gelb oder Rot Pflicht)</label>
              <textarea id="f-comment" rows={2} className={input} value={comment} onChange={e => setComment(e.target.value)} />
              <div className="mt-3 flex flex-wrap gap-2">
                {(['gruen', 'gelb', 'rot'] as ApprovalColor[]).map(c => (
                  <button key={c} onClick={() => approve(c)}
                    className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${COLOR_CLASSES[c]} ${myApproval?.color === c ? 'ring-2 ring-white' : 'opacity-80 hover:opacity-100'}`}>
                    {COLOR_LABELS[c]}
                  </button>
                ))}
                {myApproval && (
                  <button onClick={resetApproval} className="rounded-lg px-3 py-1.5 text-sm text-slate-300 hover:text-white">
                    Zurücknehmen
                  </button>
                )}
              </div>
            </div>
          ) : (
            <p className="text-sm text-amber-200">
              Dein Login ist keinem Mitglied zugeordnet. Bitte deine E-Mail in <code>studio_members</code> eintragen.
            </p>
          )}
        </section>
      )}

      {topic && (
        <section className="mt-8 border-t border-white/10 pt-6">
          <h3 className="text-lg font-semibold text-white mb-3">Verlauf</h3>
          {history.length === 0 ? (
            <p className="text-sm text-slate-400">Noch keine Einträge.</p>
          ) : (
            <ul className="space-y-2 text-sm max-h-72 overflow-y-auto pr-2">
              {history.map(h => (
                <li key={h.id} className="text-slate-300">
                  <span className="text-slate-500">
                    {new Date(h.changed_at).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}
                    {' · '}{h.changed_by_email ?? 'Import'}
                  </span>
                  <br />
                  {h.action === 'angelegt' && <>angelegt</>}
                  {h.action === 'geloescht' && <>gelöscht</>}
                  {h.action === 'freigabe' && <>Freigabe {h.field}: {h.new_value ?? 'zurückgenommen'}</>}
                  {h.action === 'geaendert' && (
                    <>{FIELD_LABELS[h.field ?? ''] ?? h.field}: <span className="line-through text-slate-500">{h.old_value ?? '–'}</span> → {h.new_value ?? '–'}</>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
