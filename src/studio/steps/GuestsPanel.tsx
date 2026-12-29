import { errorText } from './errorText';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, FileText, Plus, Save, Trash2, Upload } from 'lucide-react';
import {
  CONSENT_LABELS, consentLink, ConsentLogEntry, ConsentStatus, deleteGuest, describeLogEntry, loadConsentLog, loadGuests,
  saveGuest, StudioGuest, uploadConsent,
} from '../guests';
import ToastMessages from './ToastMessages';
import { confirmDialog } from '../ui/confirm';
import { buttonClass, iconButtonClass, linkClass, fieldClass, cardClass, sectionTitleClass } from '../ui/styles';
import { Notice } from '../ui';

const BADGE: Record<ConsentStatus, string> = {
  offen: 'border-studio-line text-studio-ink',
  angefragt: 'border-studio-wait/40 text-studio-wait',
  erteilt: 'border-studio-ok/40 text-studio-ok',
  widerrufen: 'border-studio-danger/40 text-studio-danger',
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
    <section className={cardClass} data-testid="guests">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className={sectionTitleClass}>Gäste dieser Folge</h2>
        {!adding && (
          <button onClick={() => { setAdding(true); setDraft(EMPTY); }} className={buttonClass('secondary')}>
            <Plus className="h-4 w-4" /> Gast hinzufügen
          </button>
        )}
      </div>
      <ToastMessages error={error} notice={notice} />
      {guests.length === 0 && !adding && <p className="text-sm text-studio-muted">Kein Gast. Nur bei Folgen mit Gast nötig.</p>}
      <ul className="space-y-2">
        {guests.map(g => (
          <li key={g.id} className="rounded-surface border border-studio-line p-3 space-y-2">
            <div className="flex flex-wrap items-center gap-3">
              <p className="font-medium flex-1 min-w-[10rem]">{g.name}<span className="ml-2 text-xs text-studio-muted">{[g.email, g.phone].filter(Boolean).join(' · ')}</span></p>
              <select value={g.consent_status} disabled={busy} aria-label={`Einwilligung ${g.name}`}
                onChange={e => act(async () => {
                  const s = e.target.value as ConsentStatus;
                  if (s === 'widerrufen' && !(await confirmDialog('Einwilligung als widerrufen markieren? Clips und Social Media dieser Folge werden gesperrt.', 'Als widerrufen markieren'))) return;
                  const u = await saveGuest(g.id, topicId, { ...g, consent_status: s });
                  update(guests.map(x => (x.id === u.id ? u : x)));
                })}
                className={`rounded-full border bg-transparent px-2 py-0.5 text-xs ${BADGE[g.consent_status]}`}>
                {(Object.keys(CONSENT_LABELS) as ConsentStatus[]).map(s => <option key={s} value={s} className="bg-studio-panel">{CONSENT_LABELS[s]}</option>)}
              </select>
              <Link to={`/admin/studio/einwilligung/${g.id}`} target="_blank" className={linkClass}>
                <FileText className="h-3.5 w-3.5" /> Formular drucken
              </Link>
              <label className={`inline-flex items-center gap-1 text-xs text-studio-accent cursor-pointer hover:underline ${busy ? 'opacity-50 pointer-events-none' : ''}`}>
                <Upload className="h-3.5 w-3.5" /> Unterschrift hochladen
                <input type="file" accept="application/pdf,image/jpeg,image/png" className="hidden"
                  onChange={e => { const f = e.target.files?.[0]; if (f) act(async () => { const u = await uploadConsent(g, f); update(guests.map(x => (x.id === u.id ? u : x))); setNotice('Formular gespeichert, Einwilligung erteilt.'); }); }} />
              </label>
              {g.consent_file_path && (
                <button onClick={() => act(async () => { window.open(await consentLink(g), '_blank', 'noopener'); })}
                  className={buttonClass('quiet', '', 'sm')}>
                  <ExternalLink className="h-3.5 w-3.5" /> Formular ansehen
                </button>
              )}
              <button aria-label={`${g.name} löschen`} disabled={busy}
                onClick={async () => (await confirmDialog(`${g.name} mit Formular löschen?`)) && act(async () => { await deleteGuest(g); update(guests.filter(x => x.id !== g.id)); })}
                className={iconButtonClass(true)}><Trash2 className="h-4 w-4" /></button>
            </div>
            {(() => {
              const entries = log.filter(e => e.guest_id === g.id);
              if (entries.length === 0) return null;
              const lastStatus = [...entries].reverse().find(e => e.action === 'status');
              return (
                <div className="text-xs text-studio-muted" data-testid="consent-log">
                  {lastStatus && <p>{describeLogEntry(lastStatus, names)}</p>}
                  {entries.length > 1 && (
                    <details className="mt-1">
                      <summary className="cursor-pointer text-studio-muted hover:text-studio-ink">Verlauf ({entries.length})</summary>
                      <ul className="mt-1 space-y-0.5 pl-3">
                        {[...entries].reverse().map(e => <li key={e.id}>{describeLogEntry(e, names)}</li>)}
                      </ul>
                    </details>
                  )}
                </div>
              );
            })()}
            {g.consent_status === 'widerrufen' && (
              <Notice kind="error">
                Widerruf: Clips und Social Media sind gesperrt. Von Hand entfernen: Folge bei Spotify for Creators, Transkript auf der Webseite,
                veröffentlichte Clips und Beiträge. Ob das Formular als Nachweis bleibt, klärt die rechtliche Prüfung.
              </Notice>
            )}
          </li>
        ))}
      </ul>
      {adding && (
        <div className="grid gap-2 sm:grid-cols-2 rounded-surface border border-studio-accent/40 p-3">
          <input className={fieldClass} placeholder="Name" aria-label="Name des Gasts" value={draft.name} onChange={e => setDraft(d => ({ ...d, name: e.target.value }))} />
          <input className={fieldClass} placeholder="E-Mail" type="email" value={draft.email} onChange={e => setDraft(d => ({ ...d, email: e.target.value }))} />
          <input className={fieldClass} placeholder="Telefon" value={draft.phone} onChange={e => setDraft(d => ({ ...d, phone: e.target.value }))} />
          <input className={fieldClass} placeholder="Notiz" value={draft.notes} onChange={e => setDraft(d => ({ ...d, notes: e.target.value }))} />
          <div className="sm:col-span-2 flex gap-2">
            <button disabled={busy || !draft.name.trim()}
              onClick={() => act(async () => { const g = await saveGuest(null, topicId, draft); update([...guests, g]); setAdding(false); })}
              className={buttonClass('primary')}><Save className="h-4 w-4" /> Speichern</button>
            <button onClick={() => setAdding(false)} className={buttonClass('quiet')}>Abbrechen</button>
          </div>
        </div>
      )}
      <p className="text-xs text-studio-muted">Kontaktdaten und Formulare sind personenbezogene Daten: nur ihr beide seht sie, Formulare liegen ohne öffentlichen Link.</p>
    </section>
  );
}
