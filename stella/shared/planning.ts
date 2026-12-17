// Planung: Plattformen, Status, Profilfelder, Kanalfarben. Reine Daten und
// Funktionen - von Server und Oberflaeche gemeinsam genutzt.
import type { ProjectType } from './types.ts';

export const PLATFORMS = ['tiktok', 'instagram', 'facebook', 'youtube', 'linkedin', 'x', 'threads', 'pinterest'] as const;
export type Platform = (typeof PLATFORMS)[number];

export const PLATFORM_LABELS: Record<Platform, string> = {
  tiktok: 'TikTok',
  instagram: 'Instagram',
  facebook: 'Facebook',
  youtube: 'YouTube',
  linkedin: 'LinkedIn',
  x: 'X',
  threads: 'Threads',
  pinterest: 'Pinterest',
};

// Kurzzeichen fuer Kalender-Markierungen: Farbe allein hilft Farbenblinden nicht,
// das Kuerzel allein trennt zwei Konten derselben Plattform nicht (Spec 5.2).
export const PLATFORM_SHORT: Record<Platform, string> = {
  tiktok: 'TT',
  instagram: 'IG',
  facebook: 'FB',
  youtube: 'YT',
  linkedin: 'LI',
  x: 'X',
  threads: 'TH',
  pinterest: 'PI',
};

// Wo man auf der Plattform von Hand hochlaedt (Posten von Hand, Etappe 3).
export const PLATFORM_UPLOAD_URLS: Record<Platform, string> = {
  tiktok: 'https://www.tiktok.com/upload',
  instagram: 'https://www.instagram.com/',
  facebook: 'https://www.facebook.com/',
  youtube: 'https://studio.youtube.com/',
  linkedin: 'https://www.linkedin.com/feed/',
  x: 'https://x.com/compose/post',
  threads: 'https://www.threads.net/',
  pinterest: 'https://www.pinterest.com/pin-creation-tool/',
};

export const POST_STATUSES = ['idea', 'draft', 'review', 'approved', 'scheduled', 'published'] as const;
export type PostStatus = (typeof POST_STATUSES)[number];

export const POST_STATUS_LABELS: Record<PostStatus, string> = {
  idea: 'Idee',
  draft: 'Entwurf',
  review: 'Review',
  approved: 'Freigegeben',
  scheduled: 'Geplant',
  published: 'Veröffentlicht',
};

// Statusfarben der Kalender-Chips: Grau, Bernstein, Smaragd, Blau. Diese vier sind
// fuer Kanaele tabu (siehe CHANNEL_COLORS).
export const POST_STATUS_TONE: Record<PostStatus, 'gray' | 'amber' | 'emerald' | 'blue'> = {
  idea: 'gray',
  draft: 'gray',
  review: 'amber',
  approved: 'emerald',
  scheduled: 'blue',
  published: 'emerald',
};

// Ohne Freigabekette verschwinden "Review" und "Freigegeben" als Spalten
// (Spec 3); bestehende Status bleiben unangetastet.
export function boardColumns(approvalRequired: boolean): PostStatus[] {
  return approvalRequired ? [...POST_STATUSES] : POST_STATUSES.filter((s) => s !== 'review' && s !== 'approved');
}

export const CAMPAIGN_STATUSES = ['planned', 'active', 'done'] as const;
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];
export const CAMPAIGN_STATUS_LABELS: Record<CampaignStatus, string> = {
  planned: 'Geplant',
  active: 'Läuft',
  done: 'Abgeschlossen',
};

// --- Profile ----------------------------------------------------------------

export const PROFILE_KINDS = ['persona', 'visual-dna', 'brand-profile', 'brand-visual'] as const;
export type ProfileKind = (typeof PROFILE_KINDS)[number];

export interface ProfileField {
  key: string;
  label: string;
  hint: string;
  rows: number;
}

export interface ProfileSpec {
  table: string;
  type: ProjectType;
  title: string;
  fields: ProfileField[];
}

const f = (key: string, label: string, hint: string, rows = 3): ProfileField => ({ key, label, hint, rows });

export const PROFILE_SPECS: Record<ProfileKind, ProfileSpec> = {
  persona: {
    table: 'persona_profiles',
    type: 'avatar',
    title: 'Persona',
    fields: [
      f('display_name', 'Name', 'Wie die Person heißt und sich vorstellt.', 1),
      f('background', 'Hintergrund', 'Herkunft, Lebenslauf, was sie geprägt hat.'),
      f('personality', 'Persönlichkeit', 'Eigenschaften, Haltung, Humor.'),
      f('voice', 'Stimme & Sprache', 'Wortwahl, Satzlänge, Anrede, typische Wendungen.'),
      f('values_beliefs', 'Werte & Überzeugungen', 'Wofür sie steht, worüber sie nicht spricht.'),
      f('dont', 'No-Gos', 'Was nie vorkommen darf.'),
    ],
  },
  'visual-dna': {
    table: 'visual_dnas',
    type: 'avatar',
    title: 'Visual-DNA',
    fields: [
      f('appearance', 'Aussehen', 'Gesicht, Haare, Statur – so genau, dass jedes Bild gleich aussieht.'),
      f('style', 'Stil & Kleidung', 'Typische Outfits, Accessoires.'),
      f('colors', 'Farben', 'Farbwelt und Licht.'),
      f('camera', 'Kamera & Bildaufbau', 'Perspektive, Brennweite, Hintergrund.'),
      f('negative', 'Vermeiden', 'Was im Bild nie auftauchen soll.'),
      f('references_text', 'Referenzen', 'Links zu Referenzbildern, je Zeile einer.'),
    ],
  },
  'brand-profile': {
    table: 'brand_profiles',
    type: 'brand',
    title: 'Marke',
    fields: [
      f('mission', 'Mission', 'Warum es die Marke gibt.'),
      f('audience', 'Zielgruppe', 'Für wen – und für wen nicht.'),
      f('tone', 'Tonalität', 'Wie die Marke spricht.'),
      f('positioning', 'Positionierung', 'Was sie von anderen unterscheidet.'),
      f('competitors', 'Wettbewerb', 'Vergleichbare Angebote, Abgrenzung.'),
      f('dont', 'No-Gos', 'Was die Marke nie sagt oder zeigt.'),
    ],
  },
  'brand-visual': {
    table: 'brand_visuals',
    type: 'brand',
    title: 'Markenbild',
    fields: [
      f('colors', 'Farben', 'Hausfarben mit Farbwerten.'),
      f('fonts', 'Schriften', 'Schriftarten und ihr Einsatz.'),
      f('imagery', 'Bildsprache', 'Motive, Stimmung, Licht.'),
      f('logo_url', 'Logo-Link', 'Link zum Logo (z. B. Google Drive).', 1),
      f('references_text', 'Referenzen', 'Links zu Beispielen, je Zeile einer.'),
    ],
  },
};

export function profileKindsFor(type: ProjectType): ProfileKind[] {
  return PROFILE_KINDS.filter((k) => PROFILE_SPECS[k].type === type);
}

// --- Kanalfarben --------------------------------------------------------------

// Sechs Toene, bewusst ohne Blau/Bernstein/Smaragd/Grau (Statusfarben).
export const CHANNEL_COLORS = ['#7c3aed', '#c026d3', '#e11d48', '#ea580c', '#0d9488', '#65a30d'] as const;

function hash(value: string): number {
  let h = 0;
  for (let i = 0; i < value.length; i++) h = (h * 31 + value.charCodeAt(i)) >>> 0;
  return h;
}

// Abgeleitet, nicht gespeichert. Der Hash schlaegt vor, wer zuerst da war
// (Anlagezeit), behaelt: ein neues Konto verschiebt nie eine bestehende Farbe.
export function channelColors(channels: { id: string; created_at: string }[]): Record<string, string> {
  const sorted = [...channels].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
  const taken = new Set<number>();
  const result: Record<string, string> = {};
  for (const ch of sorted) {
    const proposed = hash(ch.id) % CHANNEL_COLORS.length;
    let idx = proposed;
    for (let step = 0; step < CHANNEL_COLORS.length && taken.has(idx); step++) idx = (proposed + step + 1) % CHANNEL_COLORS.length;
    if (taken.size >= CHANNEL_COLORS.length) idx = proposed;
    taken.add(idx);
    result[ch.id] = CHANNEL_COLORS[idx];
  }
  return result;
}

// --- Datensaetze ----------------------------------------------------------------

export interface Channel {
  id: string;
  project_id: string;
  platform: Platform;
  name: string;
  handle: string;
  url: string;
  status: 'disconnected';
  created_at: string;
}

export interface Campaign {
  id: string;
  project_id: string;
  name: string;
  goal: string;
  description: string;
  status: CampaignStatus;
  starts_on: string | null;
  ends_on: string | null;
  external_ref: string | null;
  created_at: string;
  updated_at: string;
  post_count?: number;
  asset_count?: number;
}

export interface Post {
  id: string;
  project_id: string;
  campaign_id: string | null;
  target_channel: Platform | null;
  channel_id: string | null;
  title: string;
  body: string;
  hashtags: string;
  status: PostStatus;
  scheduled_at: string | null;
  external_ref: string | null;
  created_at: string;
  updated_at: string;
}
