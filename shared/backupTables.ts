// Alle Tabellen, die ins Backup unter /admin/backup kommen - in einer
// Reihenfolge, in der man sie wieder einspielen kann (Elterntabellen zuerst).
// Wird von Frontend, API und Import-Skript gemeinsam genutzt.
//
// Neue Tabelle in der Datenbank? Dann hier ergaenzen, sonst fehlt sie im Backup.
// Bewusst nicht dabei: admin_sessions (kurzlebige Logins) und die
// Passwort-Hashes in admin_users (die API laesst sie beim Export weg).
export const BACKUP_TABLES = [
  'admin_users',
  'episodes',
  'episode_transcriptions',
  'episode_links',
  'rss_sync_log',
  'analytics_sessions',
  'analytics_page_views',
  'analytics_events',
] as const;

export type BackupTable = (typeof BACKUP_TABLES)[number];

export const BACKUP_FORMAT = 'zukunft-ist-relativ-backup';
export const BACKUP_VERSION = 1;

export type BackupRow = Record<string, unknown>;

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  created_at: string;
  source: string;
  row_counts: Record<BackupTable, number>;
  tables: Record<BackupTable, BackupRow[]>;
}

export function isBackupTable(name: string): name is BackupTable {
  return (BACKUP_TABLES as readonly string[]).includes(name);
}
