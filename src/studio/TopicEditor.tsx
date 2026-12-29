import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, RotateCcw, Save, Trash2, X } from 'lucide-react';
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
  TopicStatus,
  approvalForStatus,
  nextStatusAfterApprovals,
  viewOf,
} from './types';
import DuplicateCheck from './DuplicateCheck';
import { Notice, Field, Input, Select, Textarea, Button, Tabs, Disclosure } from './ui';
import { Stepper } from './ui/Stepper';
import { buttonClass, fieldClass, labelClass, sectionTitleClass } from './ui/styles';
import { toast } from './ui/toast';
import { assignNumberIfApproved, clearApproval, createTopic, deleteTopic, loadHistory, setApproval, updateTopic } from './studioService';
import { confirmDialog } from './ui/confirm';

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
  gruen: 'bg-studio-ok text-studio-on-accent',
  gelb: 'bg-studio-wait text-studio-on-accent',
  rot: 'bg-studio-danger text-studio-on-accent',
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

type WizardKey = 'thema' | 'termine' | 'recherche';
const WIZARD: { key: WizardKey; label: string; hint: string }[] = [
  { key: 'thema', label: 'Thema', hint: 'Titel und Inhalt' },
  { key: 'termine', label: 'Termine', hint: 'Status, Nummer und Daten' },
  { key: 'recherche', label: 'Recherche', hint: 'Notizen und Dopplungen prüfen' },
];

function errorText(e: unknown): string {
  if (e && typeof e === 'object' && 'message' in e) return String((e as { message: string }).message);
  return 'Unbekannter Fehler';
}

export default function TopicEditor(props: Props) {
  const { topic, members, approvals, currentMemberId } = props;
  const initialDraft = () => (topic ? toDraft(topic) : { ...EMPTY, ...props.newDefaults });
  const [draft, setDraft] = useState<TopicDraft>(initialDraft);
  const [saving, setSaving] = useState(false);
  const [titleError, setTitleError] = useState<string | null>(null);
  const [tab, setTab] = useState<'thema' | 'freigabe' | 'verlauf'>('thema');
  const [wizard, setWizard] = useState<WizardKey>('thema');
  const [approvalError, setApprovalError] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [comment, setComment] = useState('');
  const commentRef = useRef<HTMLTextAreaElement>(null);

  const myApproval = topic && currentMemberId
    ? approvals.find(a => a.topic_id === topic.id && a.member_id === currentMemberId)
    : undefined;

  useEffect(() => {
    setDraft(initialDraft());
    setTitleError(null);
    setTab('thema');
    setWizard('thema');
    setApprovalError(null);
    setComment(myApproval?.comment ?? '');
    if (topic) loadHistory(topic.id).then(setHistory).catch(() => setHistory([]));
    else setHistory([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topic?.id]);

  useEffect(() => {
    setComment(myApproval?.comment ?? '');
    setApprovalError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topic?.id, currentMemberId]);

  const set = <K extends keyof TopicDraft>(key: K, value: TopicDraft[K]) =>
    setDraft(d => ({ ...d, [key]: value }));

  /** Stehen alle auf „Passt“, bekommt das Thema jetzt seine Folgennummer. */
  const withNumber = async (t: StudioTopic, after: StudioApproval[]) => {
    const numbered = await assignNumberIfApproved(t, members, after);
    if (numbered) {
      props.onSaved(numbered);
      set('episode_number', numbered.episode_number);
    }
    return numbered;
  };

  const numberOrNull = (v: string) => (v.trim() === '' ? null : Math.max(0, parseInt(v, 10) || 0));

  const save = async () => {
    if (!draft.title.trim()) {
      setTitleError('Bitte einen Titel eingeben.');
      setTab('thema');
      setWizard('thema');
      return;
    }
    setSaving(true);
    setTitleError(null);
    try {
      const saved = topic ? await updateTopic(topic.id, draft) : await createTopic(draft);
      props.onSaved(saved);
      // Statuswechsel auf Abgelehnt/Angenommen setzt die eigene Freigabe mit
      const autoColor = approvalForStatus(saved.status);
      if (autoColor && currentMemberId && topic?.status !== saved.status && myApproval?.color !== autoColor) {
        const note = autoColor === 'rot' ? comment.trim() || 'Thema abgelehnt' : comment;
        const a = await setApproval(saved.id, currentMemberId, autoColor, note);
        props.onApprovalChanged(a);
        if (autoColor === 'gruen') {
          await withNumber(saved, [...approvals.filter(x => !(x.topic_id === saved.id && x.member_id === currentMemberId)), a]);
        }
      } else if (!autoColor && currentMemberId && topic?.status === 'abgelehnt' && saved.status !== 'abgelehnt' && myApproval?.color === 'rot') {
        await clearApproval(saved.id, currentMemberId);
        props.onApprovalChanged({ topic_id: saved.id, member_id: currentMemberId, removed: true });
      }
      setHistory(await loadHistory(saved.id).catch(() => []));
      toast(topic ? 'Thema gespeichert.' : 'Thema angelegt.');
    } catch (e) {
      toast(errorText(e), 'error');
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!topic) return;
    if (!(await confirmDialog(`„${topic.title}“ wirklich löschen? Das lässt sich nicht rückgängig machen.`))) return;
    try {
      await deleteTopic(topic.id);
      props.onDeleted(topic.id);
      toast('Thema gelöscht.');
    } catch (e) {
      toast(errorText(e), 'error');
    }
  };

  const approve = async (color: ApprovalColor) => {
    if (!topic || !currentMemberId) return;
    if (color !== 'gruen' && !comment.trim()) {
      setApprovalError('Bei „Änderung gewünscht“ oder „Nicht dieses Thema“ bitte zuerst oben einen kurzen Kommentar eintragen.');
      commentRef.current?.focus();
      return;
    }
    setApprovalError(null);
    try {
      const a = await setApproval(topic.id, currentMemberId, color, comment);
      props.onApprovalChanged(a);
      // Stehen danach alle auf Rot -> Abgelehnt; stehen alle auf Grün -> Angenommen
      const after = [...approvals.filter(x => !(x.topic_id === topic.id && x.member_id === currentMemberId)), a];
      const wasRejected = topic.status === 'abgelehnt';
      const nextStatus = nextStatusAfterApprovals(topic.status, topic.id, members, after);
      let current = topic;
      if (nextStatus) {
        current = await updateTopic(topic.id, { ...toDraft(topic), status: nextStatus });
        props.onSaved(current);
        set('status', nextStatus);
      }
      const numbered = await withNumber(current, after);
      if (nextStatus) {
        toast(
          nextStatus === 'angenommen'
            ? (wasRejected
              ? 'Thema wurde aus „Abgelehnt“ wieder aufgenommen (Status: Angenommen, steht unter Themenideen).'
              : `Beide stehen auf „Passt“ — Status „Angenommen“${numbered ? `, Folgennummer #${numbered.episode_number}` : ''}.`)
            : 'Beide stehen auf „Nicht dieses Thema“ — Status wurde automatisch auf „Abgelehnt“ gesetzt.',
        );
      } else if (color === 'gruen') {
        toast('Deine Freigabe („Passt“) ist gespeichert. Sobald alle auf „Passt“ stehen, wechselt der Status automatisch auf „Angenommen“.');
      } else if (color === 'gelb') {
        toast('Dein Änderungswunsch ist gespeichert — das Thema steht auf „Klären“.');
      } else {
        toast('Deine Ablehnung ist gespeichert. Sobald alle „Nicht dieses Thema“ wählen, wechselt der Status automatisch auf „Abgelehnt“.');
      }
      setHistory(await loadHistory(topic.id).catch(() => []));
    } catch (e) {
      toast(errorText(e), 'error');
    }
  };

  const resetApproval = async () => {
    if (!topic || !currentMemberId) return;
    setApprovalError(null);
    try {
      await clearApproval(topic.id, currentMemberId);
      props.onApprovalChanged({ topic_id: topic.id, member_id: currentMemberId, removed: true });
      setComment('');
      if (topic.status === 'abgelehnt') {
        const saved = await updateTopic(topic.id, { ...toDraft(topic), status: 'angenommen' });
        props.onSaved(saved);
        set('status', 'angenommen');
        toast('Ablehnung zurückgenommen — das Thema steht wieder unter Themenideen.');
      }
      setHistory(await loadHistory(topic.id).catch(() => []));
    } catch (e) {
      toast(errorText(e), 'error');
    }
  };

  const reopenTopic = async () => {
    if (!topic) return;
    setSaving(true);
    setApprovalError(null);
    try {
      const saved = await updateTopic(topic.id, { ...draft, status: 'angenommen' });
      props.onSaved(saved);
      set('status', 'angenommen');
      let after = approvals;
      if (currentMemberId && myApproval?.color !== 'gruen') {
        const a = await setApproval(saved.id, currentMemberId, 'gruen', '');
        props.onApprovalChanged(a);
        after = [...approvals.filter(x => !(x.topic_id === saved.id && x.member_id === currentMemberId)), a];
        setComment('');
      }
      const numbered = await withNumber(saved, after);
      toast(numbered
        ? `Thema angenommen — Folgennummer #${numbered.episode_number}.`
        : 'Deine Freigabe ist gesetzt. Die Folgennummer kommt, sobald alle auf „Passt“ stehen.');
      setHistory(await loadHistory(saved.id).catch(() => []));
    } catch (e) {
      toast(errorText(e), 'error');
    } finally {
      setSaving(false);
    }
  };

  const dirty = JSON.stringify(draft) !== JSON.stringify(initialDraft());

  const titleField = (
    <Field label="Titel" htmlFor="f-title" className="sm:col-span-4" error={titleError}>
      <Input id="f-title" value={draft.title} aria-invalid={!!titleError}
        onChange={e => { set('title', e.target.value); setTitleError(null); }} />
    </Field>
  );
  const summaryField = (
    <Field label="Worum es geht" htmlFor="f-summary" className="sm:col-span-4">
      <Textarea id="f-summary" rows={3} value={draft.summary ?? ''} onChange={e => set('summary', e.target.value)} />
    </Field>
  );
  const planFields = (
    <>
      <Field label="Status" htmlFor="f-status">
        <Select id="f-status" value={draft.status} onChange={e => set('status', e.target.value as TopicStatus)}>
          {Object.entries(STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
      </Field>
      <Field label="Nummer" htmlFor="f-nr">
        <Input id="f-nr" inputMode="numeric" value={draft.episode_number ?? ''}
          placeholder={draft.status === 'vorschlag' ? 'frei' : ''}
          title="Selbst festlegen oder ändern, z. B. um eine Folge vorzuschieben. Ohne Nummer vergibt das Studio die nächste freie, sobald alle auf „Passt“ stehen."
          onChange={e => set('episode_number', numberOrNull(e.target.value))} />
      </Field>
      <Field label="Aufnahme" htmlFor="f-rec">
        <Input id="f-rec" type="date" value={draft.recording_date ?? ''} onChange={e => set('recording_date', e.target.value || null)} />
      </Field>
      <Field label="Veröffentlichung" htmlFor="f-pub">
        <Input id="f-pub" type="date" value={draft.publish_date ?? ''} onChange={e => set('publish_date', e.target.value || null)} />
      </Field>
    </>
  );
  const notesFields = (
    <>
      <Field label="Recherche-Notizen" htmlFor="f-notes" className="sm:col-span-4">
        <Textarea id="f-notes" rows={5} value={draft.notes ?? ''} onChange={e => set('notes', e.target.value)} />
      </Field>
      {draft.status !== 'veroeffentlicht' && (
        <div className="sm:col-span-4">
          <DuplicateCheck
            text={`${draft.title}\n${draft.summary ?? ''}\n${draft.notes ?? ''}`}
            exclude={draft.episode_number}
            onAdoptLinks={(episodeNumber, links) => {
              const existing = draft.notes ?? '';
              const additions = links
                .filter(l => !existing.includes(l.url))
                .map(l => `- Aus #${episodeNumber} (${l.title}): ${l.url}${l.description ? ` — ${l.description}` : ''}`);
              if (additions.length === 0) return;
              const block = `Links aus Folge #${episodeNumber}:\n${additions.join('\n')}`;
              set('notes', existing.trim() ? `${existing.trim()}\n\n${block}` : block);
            }}
          />
        </div>
      )}
    </>
  );

  const step = WIZARD.findIndex(w => w.key === wizard);
  const goTo = (key: WizardKey) => {
    if (key !== 'thema' && !draft.title.trim()) {
      setTitleError('Bitte einen Titel eingeben.');
      return;
    }
    setWizard(key);
  };

  return (
    <div className="rounded-surface border border-studio-line bg-studio-panel p-5 md:p-6 space-y-5" data-testid="topic-editor">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className={sectionTitleClass}>{topic ? 'Thema und Freigabe' : 'Neues Thema'}</h2>
        <button type="button" onClick={props.onClose} aria-label="Schließen"
          className="flex h-10 w-10 items-center justify-center rounded-control text-studio-muted hover:bg-studio-field hover:text-studio-ink">
          <X className="h-5 w-5" />
        </button>
      </div>

      {!topic ? (
        <form className="space-y-5" onSubmit={e => { e.preventDefault(); if (step < WIZARD.length - 1) goTo(WIZARD[step + 1].key); else save(); }}>
          <Stepper steps={WIZARD} active={wizard} onSelect={goTo} label="Schritte zum neuen Thema" testId="topic-wizard"
            states={Object.fromEntries(WIZARD.map((w, i) => [w.key, i < step ? 'fertig' : 'offen'])) as Record<WizardKey, 'fertig' | 'offen'>} />
          <div key={wizard} className="studio-pop grid grid-cols-1 gap-4 sm:grid-cols-4">
            {wizard === 'thema' && <>{titleField}{summaryField}</>}
            {wizard === 'termine' && <>{planFields}<p className="text-sm text-studio-muted sm:col-span-4">Alles hier ist freiwillig und lässt sich später ändern.</p></>}
            {wizard === 'recherche' && notesFields}
          </div>
          <div className="flex items-center justify-between gap-3">
            {step > 0
              ? <Button variant="quiet" icon={ArrowLeft} onClick={() => setWizard(WIZARD[step - 1].key)}>Zurück</Button>
              : <span />}
            <Button key={wizard} type="submit" variant="primary" busy={saving} icon={step === WIZARD.length - 1 ? Check : ArrowRight}>
              {step === WIZARD.length - 1 ? 'Thema anlegen' : 'Weiter'}
            </Button>
          </div>
        </form>
      ) : (<>
        {topic.status === 'abgelehnt' && (
          <Notice kind="warning"><div className="flex flex-wrap items-center justify-between gap-3">
            <span>Dieses Thema steht aktuell unter <strong>Abgelehnt</strong>.</span>
            <Button icon={RotateCcw} onClick={reopenTopic} disabled={saving}>Wieder aufnehmen</Button>
          </div></Notice>
        )}

        <Tabs label="Bereiche des Themas" active={tab} onChange={setTab}
          items={[{ key: 'thema', label: 'Angaben' }, { key: 'freigabe', label: 'Freigabe' }, { key: 'verlauf', label: 'Verlauf' }]} />

        <form hidden={tab !== 'thema'} className="space-y-4" onSubmit={e => { e.preventDefault(); save(); }}>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            {titleField}
            {planFields}
            {summaryField}
            {notesFields}
          </div>
          <Disclosure title="Weitere Angaben: Minuten, Transkript, Abrufe">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
              <Field label="Minuten" htmlFor="f-min">
                <Input id="f-min" inputMode="numeric" value={draft.duration_minutes ?? ''} onChange={e => set('duration_minutes', numberOrNull(e.target.value))} />
              </Field>
              <Field label="Transkript" htmlFor="f-tr" className="sm:col-span-2">
                <Input id="f-tr" value={draft.transcript_state ?? ''} onChange={e => set('transcript_state', e.target.value)} />
              </Field>
              <Field label="Abrufe erste 7 Tage" htmlFor="f-views">
                <Input id="f-views" inputMode="numeric" value={draft.views_first_7_days ?? ''} onChange={e => set('views_first_7_days', numberOrNull(e.target.value))} />
              </Field>
            </div>
          </Disclosure>
          <div className="flex flex-wrap items-center gap-3 border-t border-studio-line pt-4">
            <Button type="submit" variant="primary" icon={Save} busy={saving}>Speichern</Button>
            {viewOf(topic) === 'ideen' && (
              <Button onClick={reopenTopic} disabled={saving} data-testid="move-to-planning">Thema annehmen</Button>
            )}
            {dirty && <span className="text-sm text-studio-wait">Noch nicht gespeichert</span>}
            <Button variant="danger" icon={Trash2} onClick={remove} className="ml-auto">Löschen</Button>
          </div>
        </form>
      </>)}

      {topic && (
        <section hidden={tab !== 'freigabe'}>
          <div className="grid gap-3 sm:grid-cols-2 mb-4">
            {members.map(m => {
              const a = approvals.find(x => x.topic_id === topic.id && x.member_id === m.id);
              return (
                <div key={m.id} className="rounded-control border border-studio-line p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-studio-ink font-medium">{m.name}</span>
                    {a
                      ? <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${COLOR_CLASSES[a.color]}`}>{COLOR_LABELS[a.color]}</span>
                      : <span className="text-xs text-studio-muted">noch offen</span>}
                  </div>
                  {a?.comment && <p className="mt-2 text-sm text-studio-ink">{a.comment}</p>}
                </div>
              );
            })}
          </div>

          {currentMemberId ? (
            <div className="rounded-control bg-studio-field p-3">
              <label className={labelClass} htmlFor="f-comment">Dein Kommentar (bei Gelb oder Rot Pflicht)</label>
              <textarea ref={commentRef} id="f-comment" rows={2}
                className={`${fieldClass} ${approvalError ? 'border-studio-danger focus:border-studio-danger' : ''}`}
                value={comment}
                onChange={e => { setComment(e.target.value); if (approvalError) setApprovalError(null); }} />
              {approvalError && (
                <Notice kind="error">
                  {approvalError}
                </Notice>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                {(['gruen', 'gelb', 'rot'] as ApprovalColor[]).map(c => (
                  <button key={c} onClick={() => approve(c)}
                    className={`rounded-control px-3 py-1.5 text-sm font-semibold ${COLOR_CLASSES[c]} ${myApproval?.color === c ? 'ring-2 ring-studio-ink ring-offset-2' : 'opacity-80 hover:opacity-100'}`}>
                    {COLOR_LABELS[c]}
                  </button>
                ))}
                {myApproval && (
                  <button onClick={resetApproval} className={buttonClass('quiet', '', 'sm')}>
                    Zurücknehmen
                  </button>
                )}
              </div>
            </div>
          ) : (
            <p className="text-sm text-studio-wait">
              Dein Login ist keinem Mitglied zugeordnet. Bitte deine E-Mail in <code>studio_members</code> eintragen.
            </p>
          )}
        </section>
      )}

      {topic && (
        <section hidden={tab !== 'verlauf'}>
          {history.length === 0 ? (
            <p className="text-sm text-studio-muted">Noch keine Einträge.</p>
          ) : (
            <ul className="space-y-2 text-sm max-h-72 overflow-y-auto pr-2">
              {history.map(h => (
                <li key={h.id} className="text-studio-ink">
                  <span className="text-studio-muted">
                    {new Date(h.changed_at).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}
                    {' · '}{h.changed_by_email ?? 'Import'}
                  </span>
                  <br />
                  {h.action === 'angelegt' && <>angelegt</>}
                  {h.action === 'geloescht' && <>gelöscht</>}
                  {h.action === 'freigabe' && <>Freigabe {h.field}: {h.new_value ?? 'zurückgenommen'}</>}
                  {h.action === 'geaendert' && (
                    <>{FIELD_LABELS[h.field ?? ''] ?? h.field}: <span className="line-through text-studio-muted">{h.old_value ?? '–'}</span> → {h.new_value ?? '–'}</>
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
