import { supabase } from './supabase';

export { BACKUP_TABLES, backupFileName } from './backupCore';
export type { BackupTable, BackupFile } from './backupCore';
import { backupFileName, buildBackup, fetchAllRowsWith, type BackupFile, type BackupTable } from './backupCore';

export const fetchAllRows = (table: BackupTable, pageSize?: number) => fetchAllRowsWith(supabase, table, pageSize);

export const createBackup = (onProgress?: (table: BackupTable, rowCount: number) => void, pageSize?: number): Promise<BackupFile> =>
  buildBackup(supabase, import.meta.env.VITE_SUPABASE_URL, onProgress, pageSize);

export function downloadBackup(backup: BackupFile): string {
  const filename = backupFileName(new Date(backup.created_at));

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
