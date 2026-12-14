/**
 * Automatische Sicherung der Datenbank auf euren eigenen Server.
 *
 * Erzeugt dieselbe JSON-Datei wie der Backup-Knopf im Admin-Bereich und
 * behält nur die letzten N Dateien. Meldet sich mit einem normalen Admin-Login
 * an (kein service_role): Es kann nur gesichert werden, was ein Admin sehen darf.
 *
 * Aufruf:   npx tsx tools/sicherung/sicherung.ts
 * Täglich:  per cron, siehe tools/sicherung/README.md
 *
 * Einstellungen kommen aus Umgebungsvariablen oder tools/sicherung/.env
 * (diese Datei steht in .gitignore und darf nie ins Repo).
 */
import { createClient } from '@supabase/supabase-js';
import { mkdir, readdir, readFile, rm, writeFile, chmod } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { backupFileName, buildBackup } from '../../src/lib/backupCore';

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

/** Welche alten Sicherungen weg dürfen: nur eigene Dateien, die neuesten `keep` bleiben. */
export function filesToPrune(names: string[], keep: number): string[] {
  const own = names.filter(n => /^zir-backup-\d{4}-\d{2}-\d{2}_\d{2}-\d{2}\.json$/.test(n)).sort();
  return keep > 0 ? own.slice(0, Math.max(0, own.length - keep)) : [];
}

async function main() {
  const envFile = join(here, '.env');
  const fileEnv = existsSync(envFile) ? parseEnv(await readFile(envFile, 'utf8')) : {};
  const get = (k: string) => process.env[k] ?? fileEnv[k];

  const url = get('SUPABASE_URL');
  const anon = get('SUPABASE_ANON_KEY');
  const email = get('SICHERUNG_EMAIL');
  const password = get('SICHERUNG_PASSWORT');
  const target = resolve(get('SICHERUNG_ZIEL') ?? join(here, 'sicherungen'));
  const keep = Number(get('SICHERUNG_BEHALTEN') ?? 30);
  if (!url || !anon || !email || !password) {
    throw new Error('SUPABASE_URL, SUPABASE_ANON_KEY, SICHERUNG_EMAIL und SICHERUNG_PASSWORT müssen gesetzt sein.');
  }
  if (!Number.isInteger(keep) || keep < 1) throw new Error('SICHERUNG_BEHALTEN muss eine ganze Zahl ab 1 sein.');

  const client = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error: loginError } = await client.auth.signInWithPassword({ email, password });
  if (loginError) throw new Error(`Anmeldung fehlgeschlagen: ${loginError.message}`);

  try {
    const backup = await buildBackup(client, url);
    await mkdir(target, { recursive: true });
    const file = join(target, backupFileName(new Date(backup.created_at)));
    await writeFile(file, JSON.stringify(backup), { mode: 0o600 });
    await chmod(file, 0o600).catch(() => undefined); // nur der Besitzer darf lesen
    const total = Object.values(backup.row_counts).reduce((a, b) => a + b, 0);
    console.log(`Sicherung geschrieben: ${file} (${total} Zeilen)`);
    for (const old of filesToPrune(await readdir(target), keep)) await rm(join(target, old));
  } finally {
    await client.auth.signOut();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(e => { console.error(`Sicherung fehlgeschlagen: ${e instanceof Error ? e.message : e}`); process.exit(1); });
}
