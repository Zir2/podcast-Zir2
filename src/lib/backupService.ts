import { supabase } from './supabase';

// Alle Tabellen, die ein Admin laut RLS lesen darf - in einer Reihenfolge,
// in der man sie wieder einspielen kann (Elterntabellen zuerst).
// Bewusst nicht dabei: newsletter_subscriptions. Die darf nur service_role
// lesen, und die App schreibt nicht hinein - Newsletter-Anmeldungen gehen
// direkt an Brevo.
// Neue Tabelle in der Datenbank? Dann hier ergaenzen, sonst fehlt sie im Backup.
export const BACKUP_TABLES = [
  'admin_users',
  'episodes',
  'episode_transcriptions',
  'episode_links',
  'rss_sync_log',
  'analytics_sessions',
  'analytics_page_views',
  'analytics_events',
  // Redaktionsplan (src/studio): Mitglieder und Themen vor Freigaben und Verlauf
  'studio_members',
  'studio_topics',
  'studio_approvals',
  'studio_topic_history',
  // Stufe 2: KI-Schicht und Folgen-Paket (Auftraege vor Paketen und Fakten)
  'studio_ai_settings',
  'studio_prompt_templates',
  'studio_runs',
  'studio_packages',
  'studio_facts',
  // Stufe 4: Nach der Aufnahme
  'studio_transcript_segments',
  'studio_clips',
  // Stufe 5: Social Media
  'studio_social_posts',
  // Ergaenzungen: Tageswerte, Gaeste, Gastauftritte (Formulare liegen im Speicher, nicht im Backup)
  'studio_stats_daily',
  'studio_guests',
  'studio_appearances',
] as const;

export type BackupTable = (typeof BACKUP_TABLES)[number];

type Row = Record<string, unknown>;

export interface BackupFile {
  format: 'zukunft-ist-relativ-backup';
  version: 1;
  created_at: string;
  source: string;
  row_counts: Record<BackupTable, number>;
  tables: Record<BackupTable, Row[]>;
}

// Supabase liefert pro Anfrage hoechstens 1000 Zeilen. Ohne Paging waeren
// groessere Tabellen (vor allem Analytics) stillschweigend abgeschnitten.
const PAGE_SIZE = 1000;

export async function fetchAllRows(table: BackupTable, pageSize: number = PAGE_SIZE): Promise<Row[]> {
  // Nach id gesammelt: Kommen waehrend des Exports Zeilen dazu, verschiebt
  // sich das Paging, und einzelne Zeilen wuerden doppelt auftauchen.
  const rows = new Map<string, Row>();
  let expected = 0;

  for (let from = 0; ; from += pageSize) {
    const { data, error, count } = await supabase
      .from(table)
      .select('*', from === 0 ? { count: 'exact' } : undefined)
      .order('id')
      .range(from, from + pageSize - 1);

    if (error) throw new Error(`${table}: ${error.message}`);
    if (from === 0) expected = count ?? 0;

    for (const row of data as Row[]) rows.set(String(row.id), row);

    if (data.length < pageSize) break;
  }

  // Ist das Server-Limit kleiner als pageSize, liefert schon die erste Seite
  // weniger Zeilen und die Schleife endet zu frueh. Der Abgleich mit dem
  // Count faengt das ab, statt ein unvollstaendiges Backup auszugeben.
  if (rows.size < expected) {
    throw new Error(
      `${table}: nur ${rows.size} von ${expected} Zeilen geladen. Bitte erneut versuchen.`
    );
  }

  return [...rows.values()];
}

export async function createBackup(
  onProgress?: (table: BackupTable, rowCount: number) => void,
  pageSize: number = PAGE_SIZE
): Promise<BackupFile> {
  const tables = {} as Record<BackupTable, Row[]>;
  const row_counts = {} as Record<BackupTable, number>;

  for (const table of BACKUP_TABLES) {
    const rows = await fetchAllRows(table, pageSize);

    // RLS liefert ohne Admin-Rechte leere Ergebnisse statt eines Fehlers.
    // Der eigene Eintrag in admin_users ist fuer einen Admin aber immer
    // sichtbar - fehlt er, laeuft die Sitzung nicht mit Admin-Rechten, und
    // die Analytics-Tabellen kaemen leer ins Backup.
    if (table === 'admin_users' && rows.length === 0) {
      throw new Error(
        'Die Datenbank erkennt diese Sitzung nicht als Admin. Bitte ab- und wieder anmelden.'
      );
    }

    tables[table] = rows;
    row_counts[table] = rows.length;
    onProgress?.(table, rows.length);
  }

  return {
    format: 'zukunft-ist-relativ-backup',
    version: 1,
    created_at: new Date().toISOString(),
    source: import.meta.env.VITE_SUPABASE_URL,
    row_counts,
    tables,
  };
}

export function downloadBackup(backup: BackupFile): string {
  const d = new Date(backup.created_at);
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}-${pad(d.getMinutes())}`;
  const filename = `zir-backup-${stamp}.json`;

  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Erst nach dem Klick freigeben - sofortiges revoke bricht in manchen
  // Browsern den Download ab.
  setTimeout(() => URL.revokeObjectURL(url), 1000);

  return filename;
}
