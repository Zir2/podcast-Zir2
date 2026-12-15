import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ExternalLink, Loader2, Plus, Save, Trash2 } from 'lucide-react';
import AdminNav from '../components/AdminNav';
import { APPEARANCE_LABELS, AppearanceStatus, deleteAppearance, loadAppearances, saveAppearance, StudioAppearance } from './guests';
import { btn, card, errorText, input } from './steps/ui';
import Notice from './steps/Notice';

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
    <input className={input} type={type} placeholder={placeholder} aria-label={placeholder} value={draft[k] ?? ''} onChange={e => setDraft(d => ({ ...d, [k]: e.target.value }))} />
  );
  const form = (
    <div className="grid gap-2 sm:grid-cols-2 rounded-xl border border-cyan-400/40 p-3">
      {field('show_name', 'Name des Podcasts')}
      <select className={input} value={draft.status} aria-label="Status" onChange={e => setDraft(d => ({ ...d, status: e.target.value as AppearanceStatus }))}>
        {(Object.keys(APPEARANCE_LABELS) as AppearanceStatus[]).map(s => <option key={s} value={s}>{APPEARANCE_LABELS[s]}</option>)}
      </select>
      {field('topic', 'Thema des Auftritts')}
      {field('contact', 'Kontakt')}
      {field('appearance_date', 'Datum', 'date')}
      {field('link', 'Link zur Folge (https://…)')}
      <div className="sm:col-span-2">{field('notes', 'Notiz')}</div>
      <div className="sm:col-span-2 flex gap-2">
        <button onClick={save} disabled={busy || !draft.show_name.trim()} className={`${btn} bg-cyan-500 text-slate-900 hover:bg-cyan-400`}><Save className="h-4 w-4" /> Speichern</button>
        <button onClick={() => setEditing(null)} className={`${btn} text-slate-300`}>Abbrechen</button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-page-bg text-white">
      <AdminNav />
      <main className="mx-auto max-w-4xl px-4 md:px-8 py-8 space-y-6">
        <Link to="/admin/studio" className="inline-flex items-center gap-2 text-sm text-slate-400 hover:text-white"><ArrowLeft className="h-4 w-4" /> Alle Themen</Link>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl md:text-3xl font-bold">Gastauftritte</h1>
            <p className="text-sm text-slate-400">Andere Podcasts, in denen ihr selbst Gast sein wollt oder wart.</p>
          </div>
          {editing === null && (
            <button onClick={() => { setDraft(EMPTY); setEditing('neu'); }} className={`${btn} bg-cyan-500 text-slate-900 hover:bg-cyan-400`}><Plus className="h-4 w-4" /> Neuer Auftritt</button>
          )}
        </div>
        <Notice error={error} notice={null} />
        {editing === 'neu' && form}
        {loading ? <Loader2 className="h-8 w-8 animate-spin text-cyan-400" /> : (
          <ul className={`${card} divide-y divide-white/5 !space-y-0 !p-0`} data-testid="appearances">
            {list.length === 0 && <li className="p-5 text-sm text-slate-400">Noch keine Einträge.</li>}
            {list.map(a => (
              <li key={a.id} className="p-4">
                {editing === a.id ? form : (
                  <div className="flex flex-wrap items-center gap-3">
                    <button onClick={() => { setDraft(toDraft(a)); setEditing(a.id); }} className="flex-1 min-w-[12rem] text-left">
                      <p className="font-medium">{a.show_name}</p>
                      <p className="text-xs text-slate-400">{[a.topic, a.contact, a.appearance_date?.split('-').reverse().join('.')].filter(Boolean).join(' · ')}</p>
                    </button>
                    <span className="rounded-full border border-white/15 px-2 py-0.5 text-xs text-slate-300">{APPEARANCE_LABELS[a.status]}</span>
                    {a.link && <a href={a.link} target="_blank" rel="noopener noreferrer nofollow" className="text-cyan-300"><ExternalLink className="h-4 w-4" /></a>}
                    <button aria-label={`${a.show_name} löschen`} onClick={() => window.confirm('Eintrag löschen?') && deleteAppearance(a.id).then(() => setList(l => l.filter(x => x.id !== a.id))).catch(e => setError(errorText(e)))}
                      className="text-slate-500 hover:text-rose-300"><Trash2 className="h-4 w-4" /></button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
