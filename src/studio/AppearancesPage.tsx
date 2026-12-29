import { errorText } from './steps/errorText';
import { useEffect, useState } from 'react';
import { ExternalLink, Plus, Save, Trash2 } from 'lucide-react';
import { APPEARANCE_LABELS, AppearanceStatus, deleteAppearance, loadAppearances, saveAppearance, StudioAppearance } from './guests';
import ToastMessages from './steps/ToastMessages';
import { buttonClass, iconButtonClass, fieldClass, cardClass } from './ui/styles';
import { confirmDialog } from './ui/confirm';
import { Page, PageHeader, Loading } from './ui';

type Draft = Pick<StudioAppearance, 'show_name' | 'topic' | 'contact' | 'status' | 'appearance_date' | 'link' | 'notes'>;
const EMPTY: Draft = { show_name: '', topic: '', contact: '', status: 'idee', appearance_date: '', link: '', notes: '' };
const toDraft = (a: StudioAppearance): Draft => ({
  show_name: a.show_name, topic: a.topic ?? '', contact: a.contact ?? '', status: a.status,
  appearance_date: a.appearance_date ?? '', link: a.link ?? '', notes: a.notes ?? '',
});

/** Eigene Gastauftritte in anderen Podcasts: eine der Empfehlungen für mehr Reichweite. */
export default function AppearancesPage() {
  const [list, setList] = useState<StudioAppearance[]>([]);
  const [editing, setEditing] = useState<string | 'neu' | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { loadAppearances().then(setList).catch(e => setError(errorText(e))).finally(() => setLoading(false)); }, []);

  const save = async () => {
    setBusy(true); setError(null);
    try {
      const saved = await saveAppearance(editing === 'neu' ? null : editing, draft);
      setList(l => (editing === 'neu' ? [saved, ...l] : l.map(x => (x.id === saved.id ? saved : x))));
      setEditing(null);
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  const field = (k: keyof Draft, placeholder: string, type = 'text') => (
    <input className={fieldClass} type={type} placeholder={placeholder} aria-label={placeholder} value={draft[k] ?? ''} onChange={e => setDraft(d => ({ ...d, [k]: e.target.value }))} />
  );
  const form = (
    <div className="grid gap-2 sm:grid-cols-2 rounded-surface border border-studio-accent/40 p-3">
      {field('show_name', 'Name des Podcasts')}
      <select className={fieldClass} value={draft.status} aria-label="Status" onChange={e => setDraft(d => ({ ...d, status: e.target.value as AppearanceStatus }))}>
        {(Object.keys(APPEARANCE_LABELS) as AppearanceStatus[]).map(s => <option key={s} value={s}>{APPEARANCE_LABELS[s]}</option>)}
      </select>
      {field('topic', 'Thema des Auftritts')}
      {field('contact', 'Kontakt')}
      {field('appearance_date', 'Datum', 'date')}
      {field('link', 'Link zur Folge (https://…)')}
      <div className="sm:col-span-2">{field('notes', 'Notiz')}</div>
      <div className="sm:col-span-2 flex gap-2">
        <button onClick={save} disabled={busy || !draft.show_name.trim()} className={buttonClass('primary')}><Save className="h-4 w-4" /> Speichern</button>
        <button onClick={() => setEditing(null)} className={buttonClass('quiet')}>Abbrechen</button>
      </div>
    </div>
  );

  return (
    <Page>
        <PageHeader title="Gastauftritte" description="Andere Podcasts, in denen ihr selbst Gast sein wollt oder wart."
          actions={editing === null && <button onClick={() => { setDraft(EMPTY); setEditing('neu'); }} className={buttonClass('primary')}><Plus className="h-4 w-4" /> Neuer Auftritt</button>} />
        <ToastMessages error={error} notice={null} />
        {editing === 'neu' && form}
        {loading ? <Loading /> : (
          <ul className={`${cardClass} divide-y divide-studio-line !space-y-0 !p-0`} data-testid="appearances">
            {list.length === 0 && <li className="p-5 text-sm text-studio-muted">Noch keine Einträge.</li>}
            {list.map(a => (
              <li key={a.id} className="p-4">
                {editing === a.id ? form : (
                  <div className="flex flex-wrap items-center gap-3">
                    <button onClick={() => { setDraft(toDraft(a)); setEditing(a.id); }} className="flex-1 min-w-[12rem] text-left">
                      <p className="font-medium">{a.show_name}</p>
                      <p className="text-xs text-studio-muted">{[a.topic, a.contact, a.appearance_date?.split('-').reverse().join('.')].filter(Boolean).join(' · ')}</p>
                    </button>
                    <span className="rounded-full border border-studio-line px-2 py-0.5 text-xs text-studio-ink">{APPEARANCE_LABELS[a.status]}</span>
                    {a.link && <a href={a.link} target="_blank" rel="noopener noreferrer nofollow" className="text-studio-accent"><ExternalLink className="h-4 w-4" /></a>}
                    <button aria-label={`${a.show_name} löschen`} onClick={async () => (await confirmDialog('Eintrag löschen?')) && deleteAppearance(a.id).then(() => setList(l => l.filter(x => x.id !== a.id))).catch(e => setError(errorText(e)))}
                      className={iconButtonClass(true)}><Trash2 className="h-4 w-4" /></button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Page>
  );
}
