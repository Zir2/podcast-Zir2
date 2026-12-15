import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, FileText, Plus, Save, Trash2, Upload } from 'lucide-react';
import {
  CONSENT_LABELS, consentLink, ConsentLogEntry, ConsentStatus, deleteGuest, describeLogEntry, loadConsentLog, loadGuests,
  saveGuest, StudioGuest, uploadConsent,
} from '../guests';
import { btn, card, errorText, input } from './ui';
import Notice from './Notice';

const BADGE: Record<ConsentStatus, string> = {
  offen: 'border-slate-500/40 text-slate-300',
  angefragt: 'border-amber-400/40 text-amber-200',
  erteilt: 'border-emerald-500/40 text-emerald-300',
  widerrufen: 'border-rose-500/40 text-rose-200',
};

const EMPTY = { name: '', email: '', phone: '', notes: '', consent_status: 'offen' as ConsentStatus, consent_date: '' };

/** Gäste einer Folge mit Einwilligung. Ohne erteilte Einwilligung sind Clips und Social Media gesperrt. */
export default function GuestsPanel({ topicId, onChanged }: { topicId: string; onChanged: (g: StudioGuest[]) => void }) {
  const [guests, setGuests] = useState<StudioGuest[]>([]);
  const [draft, setDraft] = useState(EMPTY);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [log, setLog] = useState<ConsentLogEntry[]>([]);
  const [names, setNames] = useState<Map<string, string>>(new Map());

  useEffect(() => { loadGuests(topicId).then(g => { setGuests(g); onChanged(g); }).catch(e => setError(errorText(e))); }, [topicId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Protokoll neu laden, sobald sich Gäste ändern (der Server schreibt es per Trigger)
  useEffect(() => {
    loadConsentLog(guests.map(g => g.id)).then(r => { setLog(r.log); setNames(r.names); }).catch(() => undefined);
  }, [guests]);

  const update = (list: StudioGuest[]) => { setGuests(list); onChanged(list); };
  const act = async (fn: () => Promise<void>) => {
    setBusy(true); setError(null); setNotice(null);
    try { await fn(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };

  return (
    <section className={card} data-testid="guests">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Gäste dieser Folge</h2>
        {!adding && (
          <button onClick={() => { setAdding(true); setDraft(EMPTY); }} className={`${btn} border border-white/15 text-slate-200 hover:bg-white/5`}>
            <Plus className="h-4 w-4" /> Gast hinzufügen
          </button>
        )}
      </div>
      <Notice error={error} notice={notice} />
      {guests.length === 0 && !adding && <p className="text-sm text-slate-400">Kein Gast. Nur bei Folgen mit Gast nötig.</p>}
      <ul className="space-y-2">
        {guests.map(g => (
          <li key={g.id} className="rounded-xl border border-white/10 p-3 space-y-2">
            <div className="flex flex-wrap items-center gap-3">
              <p className="font-medium flex-1 min-w-[10rem]">{g.name}<span className="ml-2 text-xs text-slate-400">{[g.email, g.phone].filter(Boolean).join(' · ')}</span></p>
              <select value={g.consent_status} disabled={busy} aria-label={`Einwilligung ${g.name}`}
                onChange={e => act(async () => {
                  const s = e.target.value as ConsentStatus;
                  if (s === 'widerrufen' && !window.confirm('Einwilligung als widerrufen markieren? Clips und Social Media dieser Folge werden gesperrt.')) return;
                  const u = await saveGuest(g.id, topicId, { ...g, consent_status: s });
                  update(guests.map(x => (x.id === u.id ? u : x)));
                })}
                className={`rounded-full border bg-transparent px-2 py-0.5 text-xs ${BADGE[g.consent_status]}`}>
                {(Object.keys(CONSENT_LABELS) as ConsentStatus[]).map(s => <option key={s} value={s} className="bg-slate-900">{CONSENT_LABELS[s]}</option>)}
              </select>
              <Link to={`/admin/studio/einwilligung/${g.id}`} target="_blank" className="inline-flex items-center gap-1 text-xs text-cyan-300 hover:underline">
                <FileText className="h-3.5 w-3.5" /> Formular drucken
              </Link>
              <label className={`inline-flex items-center gap-1 text-xs text-cyan-300 cursor-pointer hover:underline ${busy ? 'opacity-50 pointer-events-none' : ''}`}>
                <Upload className="h-3.5 w-3.5" /> Unterschrift hochladen
                <input type="file" accept="application/pdf,image/jpeg,image/png" className="hidden"
                  onChange={e => { const f = e.target.files?.[0]; if (f) act(async () => { const u = await uploadConsent(g, f); update(guests.map(x => (x.id === u.id ? u : x))); setNotice('Formular gespeichert, Einwilligung erteilt.'); }); }} />
              </label>
              {g.consent_file_path && (
                <button onClick={() => act(async () => { window.open(await consentLink(g), '_blank', 'noopener'); })}
                  className="inline-flex items-center gap-1 text-xs text-slate-300 hover:text-white">
                  <ExternalLink className="h-3.5 w-3.5" /> Formular ansehen
                </button>
              )}
              <button aria-label={`${g.name} löschen`} disabled={busy}
                onClick={() => window.confirm(`${g.name} mit Formular löschen?`) && act(async () => { await deleteGuest(g); update(guests.filter(x => x.id !== g.id)); })}
                className="text-slate-500 hover:text-rose-300"><Trash2 className="h-4 w-4" /></button>
            </div>
            {(() => {
              const entries = log.filter(e => e.guest_id === g.id);
              if (entries.length === 0) return null;
              const lastStatus = [...entries].reverse().find(e => e.action === 'status');
              return (
                <div className="text-xs text-slate-400" data-testid="consent-log">
                  {lastStatus && <p>{describeLogEntry(lastStatus, names)}</p>}
                  {entries.length > 1 && (
                    <details className="mt-1">
                      <summary className="cursor-pointer text-slate-500 hover:text-slate-300">Verlauf ({entries.length})</summary>
                      <ul className="mt-1 space-y-0.5 pl-3">
                        {[...entries].reverse().map(e => <li key={e.id}>{describeLogEntry(e, names)}</li>)}
                      </ul>
                    </details>
                  )}
                </div>
              );
            })()}
            {g.consent_status === 'widerrufen' && (
              <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-2 text-xs text-rose-100">
                Widerruf: Clips und Social Media sind gesperrt. Von Hand entfernen: Folge bei Spotify for Creators, Transkript auf der Webseite,
                veröffentlichte Clips und Beiträge. Ob das Formular als Nachweis bleibt, klärt die rechtliche Prüfung.
              </div>
            )}
          </li>
        ))}
      </ul>
      {adding && (
        <div className="grid gap-2 sm:grid-cols-2 rounded-xl border border-cyan-400/40 p-3">
          <input className={input} placeholder="Name" aria-label="Name des Gasts" value={draft.name} onChange={e => setDraft(d => ({ ...d, name: e.target.value }))} />
          <input className={input} placeholder="E-Mail" type="email" value={draft.email} onChange={e => setDraft(d => ({ ...d, email: e.target.value }))} />
          <input className={input} placeholder="Telefon" value={draft.phone} onChange={e => setDraft(d => ({ ...d, phone: e.target.value }))} />
          <input className={input} placeholder="Notiz" value={draft.notes} onChange={e => setDraft(d => ({ ...d, notes: e.target.value }))} />
          <div className="sm:col-span-2 flex gap-2">
            <button disabled={busy || !draft.name.trim()}
              onClick={() => act(async () => { const g = await saveGuest(null, topicId, draft); update([...guests, g]); setAdding(false); })}
              className={`${btn} bg-cyan-500 text-slate-900 hover:bg-cyan-400`}><Save className="h-4 w-4" /> Speichern</button>
            <button onClick={() => setAdding(false)} className={`${btn} text-slate-300`}>Abbrechen</button>
          </div>
        </div>
      )}
      <p className="text-xs text-slate-500">Kontaktdaten und Formulare sind personenbezogene Daten: nur ihr beide seht sie, Formulare liegen ohne öffentlichen Link.</p>
    </section>
  );
}
