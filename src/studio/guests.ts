import { repo } from './repo';

export type ConsentStatus = 'offen' | 'angefragt' | 'erteilt' | 'widerrufen';
export const CONSENT_LABELS: Record<ConsentStatus, string> = {
  offen: 'Noch nicht angefragt',
  angefragt: 'Angefragt',
  erteilt: 'Erteilt',
  widerrufen: 'Widerrufen',
};

export interface StudioGuest {
  id: string;
  topic_id: string | null;
  name: string;
  email: string | null;
  phone: string | null;
  notes: string | null;
  consent_status: ConsentStatus;
  consent_date: string | null;
  consent_file_path: string | null;
  created_at: string;
  updated_at: string;
}

export type AppearanceStatus = 'idee' | 'angefragt' | 'zugesagt' | 'aufgenommen' | 'erschienen' | 'abgesagt';
export const APPEARANCE_LABELS: Record<AppearanceStatus, string> = {
  idee: 'Idee', angefragt: 'Angefragt', zugesagt: 'Zugesagt', aufgenommen: 'Aufgenommen', erschienen: 'Erschienen', abgesagt: 'Abgesagt',
};

export interface StudioAppearance {
  id: string;
  show_name: string;
  topic: string | null;
  contact: string | null;
  status: AppearanceStatus;
  appearance_date: string | null;
  link: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export const CONSENT_BUCKET = 'studio-einwilligungen';
const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED = ['application/pdf', 'image/jpeg', 'image/png'];

// --- Reine Funktionen (getestet) ----------------------------------------------

/**
 * Darf die Folge mit Clips und Social Media veröffentlicht werden?
 * Nur, wenn jeder Gast dieser Folge seine Einwilligung erteilt hat.
 */
export function consentBlock(guests: Pick<StudioGuest, 'name' | 'consent_status'>[]): { blocked: boolean; reason: string | null; revoked: boolean } {
  const missing = guests.filter(g => g.consent_status !== 'erteilt');
  if (missing.length === 0) return { blocked: false, reason: null, revoked: false };
  const revoked = missing.some(g => g.consent_status === 'widerrufen');
  return {
    blocked: true,
    revoked,
    reason: revoked
      ? `Einwilligung widerrufen: ${missing.filter(g => g.consent_status === 'widerrufen').map(g => g.name).join(', ')}.`
      : `Einwilligung fehlt noch: ${missing.map(g => g.name).join(', ')}.`,
  };
}

/** Prüft eine Datei für den Upload; gibt einen Fehlertext oder null zurück. */
export function checkConsentFile(file: Pick<File, 'type' | 'size' | 'name'>): string | null {
  if (!ALLOWED.includes(file.type)) return 'Bitte ein PDF, JPG oder PNG hochladen.';
  if (file.size > MAX_BYTES) return 'Die Datei ist größer als 10 MB.';
  return null;
}

export function safeFileName(name: string): string {
  const base = name.normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^\w.-]+/g, '_').replace(/_+/g, '_');
  return base.slice(-80) || 'formular';
}

// --- Datenzugriff ------------------------------------------------------------

export const loadGuests = (topicId: string) =>
  repo.list<StudioGuest>('studio_guests', { eq: { topic_id: topicId }, order: 'created_at' });

export async function saveGuest(id: string | null, topicId: string, g: Pick<StudioGuest, 'name' | 'email' | 'phone' | 'notes' | 'consent_status' | 'consent_date'>) {
  if (!g.name.trim()) throw new Error('Bitte einen Namen eintragen.');
  const row = {
    name: g.name.trim(), email: g.email?.trim() || null, phone: g.phone?.trim() || null, notes: g.notes?.trim() || null,
    consent_status: g.consent_status, consent_date: g.consent_date || null, updated_at: new Date().toISOString(),
  };
  return id
    ? repo.update<StudioGuest>('studio_guests', { id }, row)
    : repo.insert<StudioGuest>('studio_guests', { ...row, topic_id: topicId });
}

export async function deleteGuest(g: StudioGuest) {
  if (g.consent_file_path) await repo.removeFile(CONSENT_BUCKET, g.consent_file_path).catch(() => undefined);
  await repo.remove('studio_guests', { id: g.id });
}

/** Lädt das unterschriebene Formular hoch und setzt die Einwilligung auf „erteilt“. */
export async function uploadConsent(g: StudioGuest, file: File) {
  const problem = checkConsentFile(file);
  if (problem) throw new Error(problem);
  const path = `${g.id}/${Date.now()}-${safeFileName(file.name)}`;
  const stored = await repo.uploadFile(CONSENT_BUCKET, path, file);
  if (stored === null) throw new Error('Hochladen ist im Test-Modus nicht möglich.');
  if (g.consent_file_path) await repo.removeFile(CONSENT_BUCKET, g.consent_file_path).catch(() => undefined);
  return repo.update<StudioGuest>('studio_guests', { id: g.id }, {
    consent_file_path: stored, consent_status: 'erteilt',
    consent_date: g.consent_date ?? new Date().toISOString().slice(0, 10), updated_at: new Date().toISOString(),
  });
}

export const consentLink = (g: StudioGuest) => repo.signedUrl(CONSENT_BUCKET, g.consent_file_path as string);

export const loadAppearances = () => repo.list<StudioAppearance>('studio_appearances', { order: 'created_at', ascending: false });

export async function saveAppearance(id: string | null, a: Pick<StudioAppearance, 'show_name' | 'topic' | 'contact' | 'status' | 'appearance_date' | 'link' | 'notes'>) {
  if (!a.show_name.trim()) throw new Error('Bitte den Namen des Podcasts eintragen.');
  const link = a.link?.trim() || null;
  if (link && !/^https?:\/\//i.test(link)) throw new Error('Der Link muss mit http:// oder https:// beginnen.');
  const row = {
    show_name: a.show_name.trim(), topic: a.topic?.trim() || null, contact: a.contact?.trim() || null, status: a.status,
    appearance_date: a.appearance_date || null, link, notes: a.notes?.trim() || null, updated_at: new Date().toISOString(),
  };
  return id ? repo.update<StudioAppearance>('studio_appearances', { id }, row) : repo.insert<StudioAppearance>('studio_appearances', row);
}

export const deleteAppearance = (id: string) => repo.remove('studio_appearances', { id });

// --- Protokoll der Einwilligung (db/migrations/0006, schreibt ein Trigger) ----

export interface ConsentLogEntry {
  id: number;
  guest_id: string;
  action: 'status' | 'formular' | 'formular_entfernt';
  old_status: ConsentStatus | null;
  new_status: ConsentStatus | null;
  changed_by_email: string | null;
  changed_at: string;
}

/** Protokoll aller Gäste einer Folge, älteste zuerst, plus E-Mail → Name der Mitglieder. */
export async function loadConsentLog(guestIds: string[]): Promise<{ log: ConsentLogEntry[]; names: Map<string, string> }> {
  if (guestIds.length === 0) return { log: [], names: new Map() };
  const [lists, members] = await Promise.all([
    Promise.all(guestIds.map(id => repo.list<ConsentLogEntry>('studio_guest_consent_log', { eq: { guest_id: id }, order: 'changed_at' }))),
    repo.list<{ email: string; name: string }>('studio_members'),
  ]);
  return { log: lists.flat(), names: new Map(members.map(m => [m.email.toLowerCase(), m.name])) };
}

/** „Erteilt von Patrick am 15.12.2026, 14:32“ */
export function describeLogEntry(e: ConsentLogEntry, names: Map<string, string>): string {
  const who = e.changed_by_email ? (names.get(e.changed_by_email.toLowerCase()) ?? e.changed_by_email) : 'unbekannt';
  const when = new Date(e.changed_at).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const what = e.action === 'formular'
    ? 'Formular hochgeladen'
    : e.action === 'formular_entfernt'
      ? 'Formular entfernt'
      : e.old_status === null
        ? `Angelegt als „${CONSENT_LABELS[e.new_status ?? 'offen']}“`
        : `${CONSENT_LABELS[e.new_status ?? 'offen']}`;
  return `${what} von ${who} am ${when}`;
}
