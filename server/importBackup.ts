import {
  BACKUP_FORMAT,
  BACKUP_TABLES,
  BACKUP_VERSION,
  isOptionalBackupTable,
  type BackupRow,
  type BackupTable,
} from '../shared/backupTables.ts';
import type { Sql, Tx } from './db.ts';

const CHUNK_SIZE = 500;

export interface ImportOptions {
  // Vorhandene Daten ersetzen. Ohne die Option bricht der Import ab, sobald
  // eine der Tabellen schon Zeilen enthaelt.
  replace: boolean;
}

// Spielt eine Backup-Datei von /admin/backup ein - sowohl die alten aus
// Supabase als auch die neuen aus der eigenen API (gleiches Format).
// Alles in einer Transaktion: Geht irgendetwas schief, bleibt die Datenbank
// wie sie war.
export async function importBackup(sql: Sql, input: unknown, { replace }: ImportOptions) {
  const tables = validateBackup(input);
  // Aeltere Backups ohne Studio-Tabellen: diese Tabellen bleiben, wie sie sind.
  const included = BACKUP_TABLES.filter((t) => Array.isArray(tables[t]));

  const columnRows = await sql<{ table_name: string; column_name: string }[]>`
    select table_name, column_name from information_schema.columns
    where table_schema = current_schema() and table_name in ${sql(BACKUP_TABLES as unknown as string[])}
  `;
  const known = new Map<string, Set<string>>();
  for (const { table_name, column_name } of columnRows) {
    if (!known.has(table_name)) known.set(table_name, new Set());
    known.get(table_name)!.add(column_name);
  }

  // Spalten pruefen, bevor irgendetwas geschrieben wird: Eine Spalte, die es
  // im Schema nicht gibt, wuerde sonst still verloren gehen.
  const columnsByTable = new Map<BackupTable, string[]>();
  for (const table of included) {
    const schemaColumns = known.get(table);
    if (!schemaColumns) throw new Error(`Tabelle ${table} fehlt in der Datenbank. Erst migrieren.`);
    const columns = [...new Set(tables[table].flatMap((row) => Object.keys(row)))];
    const unknown = columns.filter((col) => !schemaColumns.has(col));
    if (unknown.length > 0) {
      throw new Error(`${table}: Spalten im Backup, die es im Schema nicht gibt: ${unknown.join(', ')}`);
    }
    columnsByTable.set(table, columns);
  }

  return sql.begin(async (tx) => {
    const before = await countRows(tx);
    const filled = included.filter((t) => before[t] > 0);
    if (filled.length > 0 && !replace) {
      throw new Error(
        `Die Datenbank enthaelt schon Daten (${filled.map((t) => `${t}: ${before[t]}`).join(', ')}). ` +
          'Zum Ersetzen mit --replace aufrufen.'
      );
    }

    // Passwoerter stehen nicht im Backup. Beim Ersetzen bleiben sie fuer alle
    // Admins erhalten, die es danach noch gibt.
    const passwords = await tx<{ email: string; password_hash: string }[]>`
      select email, password_hash from admin_users where password_hash is not null
    `;

    // studio_api_tokens haengt an admin_users und muss mit geleert werden.
    await tx`truncate ${tx(['admin_sessions', 'studio_api_tokens', ...included])}`;
    // Der Studio-Verlauf kommt aus der Datei; die Trigger sollen beim
    // Einfuegen keine zusaetzlichen Eintraege schreiben.
    await tx`select set_config('app.skip_history', 'on', true)`;

    for (const table of included) {
      const columns = columnsByTable.get(table)!;
      const rows = tables[table].map((row) => Object.fromEntries(columns.map((col) => [col, row[col] ?? null])));
      for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
        await tx`insert into ${tx(table)} ${tx(rows.slice(i, i + CHUNK_SIZE), columns)}`;
      }
    }

    for (const { email, password_hash } of passwords) {
      await tx`update admin_users set password_hash = ${password_hash} where lower(email) = lower(${email})`;
    }

    // Laufende Nummern der Protokoll-Tabellen hinter die eingespielten IDs setzen
    for (const log of ['studio_topic_history', 'studio_guest_consent_log'] as const) {
      if (!included.includes(log)) continue;
      await tx`
        select setval(pg_get_serial_sequence(${log}, 'id'),
                      coalesce((select max(id) from ${tx(log)}), 0) + 1, false)
      `;
    }

    const after = await countRows(tx);
    for (const table of included) {
      if (after[table] !== tables[table].length) {
        throw new Error(`${table}: ${after[table]} statt ${tables[table].length} Zeilen eingespielt.`);
      }
    }
    return after;
  });
}

function validateBackup(input: unknown): Record<BackupTable, BackupRow[]> {
  const backup = input as { format?: unknown; version?: unknown; tables?: unknown };
  if (typeof backup !== 'object' || backup === null || backup.format !== BACKUP_FORMAT) {
    throw new Error('Das ist keine Backup-Datei von /admin/backup.');
  }
  if (backup.version !== BACKUP_VERSION) {
    throw new Error(`Backup-Version ${String(backup.version)} wird nicht unterstuetzt (erwartet: ${BACKUP_VERSION}).`);
  }
  const tables = backup.tables as Record<string, unknown> | undefined;
  for (const table of BACKUP_TABLES) {
    const rows = tables?.[table];
    if (rows === undefined && isOptionalBackupTable(table)) continue;
    if (!Array.isArray(rows) || rows.some((r) => typeof r !== 'object' || r === null || Array.isArray(r))) {
      throw new Error(`Tabelle ${table} fehlt im Backup oder ist kaputt.`);
    }
  }
  return tables as Record<BackupTable, BackupRow[]>;
}

async function countRows(sql: Tx): Promise<Record<BackupTable, number>> {
  const counts = {} as Record<BackupTable, number>;
  for (const table of BACKUP_TABLES) {
    const [{ count }] = await sql<{ count: number }[]>`select count(*)::int as count from ${sql(table)}`;
    counts[table] = count;
  }
  return counts;
}
