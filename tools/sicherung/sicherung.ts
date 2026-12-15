/**
 * Automatische Sicherung der Datenbank auf euren eigenen Server.
 *
 * Erzeugt dieselbe JSON-Datei wie der Backup-Knopf im Admin-Bereich und
 * behält nur die letzten N Dateien. Meldet sich mit einem normalen Admin-Login
 * an der eigenen API an (/api/auth/login) und holt jede Tabelle über
 * /api/admin/backup/<tabelle> - genau wie die Backup-Seite im Browser.
 *
 * Aufruf:   node tools/sicherung/sicherung.ts   (Node 22.18+, ohne Build)
 * Täglich:  per cron, siehe tools/sicherung/README.md
 *
 * Einstellungen kommen aus Umgebungsvariablen oder tools/sicherung/.env
 * (diese Datei steht in .gitignore und darf nie ins Repo).
 */
import { mkdir, readdir, readFile, rm, writeFile, chmod } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BACKUP_FORMAT, BACKUP_TABLES, BACKUP_VERSION, type BackupFile, type BackupRow, type BackupTable } from '../../shared/backupTables.ts';

const here = dirname(fileURLToPath(import.meta.url));

/** Einfache KEY=WERT-Datei lesen; bestehende Umgebungsvariablen haben Vorrang. */
export function parseEnv(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (!m) continue;
    out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return out;
}

/** Dateiname wie beim Backup-Knopf: zir-backup-JJJJ-MM-TT_HH-MM.json (Ortszeit). */
export function backupFileName(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `zir-backup-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}-${pad(d.getMinutes())}.json`;
}

/** Meldet sich an der API an und baut dieselbe Datei wie die Backup-Seite. */
export async function fetchBackup(baseUrl: string, email: string, password: string, fetchFn: typeof fetch = fetch): Promise<BackupFile> {
  const base = baseUrl.replace(/\/+$/, '');
  const login = await fetchFn(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!login.ok) throw new Error(`Anmeldung fehlgeschlagen (HTTP ${login.status})`);
  const cookie = (login.headers.get('set-cookie') ?? '').split(';')[0];
  if (!cookie) throw new Error('Anmeldung ohne Sitzungs-Cookie');
  try {
    const tables = {} as Record<BackupTable, BackupRow[]>;
    const row_counts = {} as Record<BackupTable, number>;
    for (const table of BACKUP_TABLES) {
      const res = await fetchFn(`${base}/api/admin/backup/${table}`, { headers: { Cookie: cookie } });
      if (!res.ok) throw new Error(`Tabelle ${table}: HTTP ${res.status}`);
      tables[table] = (await res.json()) as BackupRow[];
      row_counts[table] = tables[table].length;
    }
    return { format: BACKUP_FORMAT, version: BACKUP_VERSION, created_at: new Date().toISOString(), source: base, row_counts, tables };
  } finally {
    await fetchFn(`${base}/api/auth/logout`, { method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: '{}' }).catch(() => undefined);
  }
}

/** Welche alten Sicherungen weg dürfen: nur eigene Dateien, die neuesten `keep` bleiben. */
export function filesToPrune(names: string[], keep: number): string[] {
  const own = names.filter(n => /^zir-backup-\d{4}-\d{2}-\d{2}_\d{2}-\d{2}\.json$/.test(n)).sort();
  return keep > 0 ? own.slice(0, Math.max(0, own.length - keep)) : [];
}

async function main() {
  const envFile = join(here, '.env');
  const fileEnv = existsSync(envFile) ? parseEnv(await readFile(envFile, 'utf8')) : {};
  const get = (k: string) => process.env[k] ?? fileEnv[k];

  const url = get('SICHERUNG_URL');
  const email = get('SICHERUNG_EMAIL');
  const password = get('SICHERUNG_PASSWORT');
  const target = resolve(get('SICHERUNG_ZIEL') ?? join(here, 'sicherungen'));
  const keep = Number(get('SICHERUNG_BEHALTEN') ?? 30);
  if (!url || !email || !password) {
    throw new Error('SICHERUNG_URL, SICHERUNG_EMAIL und SICHERUNG_PASSWORT müssen gesetzt sein.');
  }
  if (!Number.isInteger(keep) || keep < 1) throw new Error('SICHERUNG_BEHALTEN muss eine ganze Zahl ab 1 sein.');

  const backup = await fetchBackup(url, email, password);
  await mkdir(target, { recursive: true });
  const file = join(target, backupFileName(new Date(backup.created_at)));
  await writeFile(file, JSON.stringify(backup), { mode: 0o600 });
  await chmod(file, 0o600).catch(() => undefined); // nur der Besitzer darf lesen
  const total = Object.values(backup.row_counts).reduce((a, b) => a + b, 0);
  console.log(`Sicherung geschrieben: ${file} (${total} Zeilen)`);
  for (const old of filesToPrune(await readdir(target), keep)) await rm(join(target, old));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(e => { console.error(`Sicherung fehlgeschlagen: ${e instanceof Error ? e.message : e}`); process.exit(1); });
}
