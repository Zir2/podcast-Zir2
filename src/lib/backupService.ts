import { api } from './api';
import {
  BACKUP_FORMAT,
  BACKUP_TABLES,
  BACKUP_VERSION,
  type BackupFile,
  type BackupRow,
  type BackupTable,
} from '../../shared/backupTables';

// Tabellenliste und Dateiformat teilen sich Frontend, API und Import-Skript
// (shared/backupTables.ts). Neue Tabelle? Dort ergaenzen.
export { BACKUP_TABLES };
export type { BackupFile, BackupTable };

// Laedt die Tabellen einzeln, damit die Seite den Fortschritt zeigen kann.
// Die API liefert jede Tabelle komplett (kein 1000-Zeilen-Limit mehr) und
// prueft selbst, ob die Sitzung einem Admin gehoert.
export async function createBackup(
  onProgress?: (table: BackupTable, rowCount: number) => void
): Promise<BackupFile> {
  const tables = {} as Record<BackupTable, BackupRow[]>;
  const row_counts = {} as Record<BackupTable, number>;

  for (const table of BACKUP_TABLES) {
    const rows = await api<BackupRow[]>(`/admin/backup/${table}`);
    tables[table] = rows;
    row_counts[table] = rows.length;
    onProgress?.(table, rows.length);
  }

  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    created_at: new Date().toISOString(),
    source: window.location.origin,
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
