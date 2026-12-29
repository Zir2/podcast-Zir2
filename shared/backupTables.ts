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
  // Studio (db/migrations/0002_studio.sql)
  'studio_members',
  'studio_topics',
  'studio_approvals',
  'studio_topic_history',
  'studio_ai_settings',
  'studio_ai_models',
  'studio_ai_usage',
  'studio_prompt_templates',
  'studio_runs',
  'studio_packages',
  'studio_guides',
  'studio_facts',
  'studio_transcript_segments',
  'studio_clips',
  'studio_social_posts',
  'studio_stats_daily',
  'studio_guests',
  'studio_guest_consent_log',
  'studio_appearances',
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

// Tabellen, die in aelteren Backups (vor dem Studio) noch fehlen. Fehlen sie
// in einer Datei, laesst der Import sie unangetastet, statt abzubrechen.
export function isOptionalBackupTable(name: string): boolean {
  return name.startsWith('studio_');
}

export function isBackupTable(name: string): name is BackupTable {
  return (BACKUP_TABLES as readonly string[]).includes(name);
}
