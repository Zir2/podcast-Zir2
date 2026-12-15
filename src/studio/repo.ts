import { api, ApiError } from '../lib/api';

/**
 * Schmale Datenzugriffs-Schicht für das Studio.
 * Standard ist die eigene API (/api/admin/studio); wer was darf, prüft der Server. Eine andere Umsetzung (z. B. für lokale Tests ohne
 * Datenbank) kann per setRepo() eingesetzt werden, ohne die Seiten anzufassen.
 */
export type Filter = Record<string, string | number | boolean | null>;

export interface Repo {
  list<T>(table: string, opts?: { eq?: Filter; order?: string; ascending?: boolean; limit?: number }): Promise<T[]>;
  get<T>(table: string, eq: Filter): Promise<T | null>;
  insert<T>(table: string, row: Record<string, unknown>): Promise<T>;
  insertMany(table: string, rows: Record<string, unknown>[]): Promise<void>;
  update<T>(table: string, eq: Filter, patch: Record<string, unknown>): Promise<T>;
  upsert<T>(table: string, row: Record<string, unknown>, onConflict: string): Promise<T>;
  upsertMany(table: string, rows: Record<string, unknown>[], onConflict: string): Promise<void>;
  remove(table: string, eq: Filter): Promise<void>;
  rpc<T>(fn: string): Promise<T>;
  /** Ruft eine Server-Funktion auf (studio-ai, studio-notify); null = hier nicht verfügbar */
  invoke(fn: string, body: Record<string, unknown>): Promise<{ error: string | null } | null>;
  /** Datei in einen privaten Speicher-Bucket laden; null = hier nicht verfügbar */
  uploadFile(bucket: string, path: string, file: File): Promise<string | null>;
  /** Link auf eine private Datei (öffnet nur mit Admin-Login) */
  signedUrl(bucket: string, path: string): Promise<string>;
  removeFile(bucket: string, path: string): Promise<void>;
  /** Abgemeldet oder lokal: E-Mail des angemeldeten Nutzers, sonst null */
  userEmail(): Promise<string | null>;
}

const db = <T>(body: Record<string, unknown>) =>
  api<T>('/admin/studio/db', { method: 'POST', body });

/** Datei als Base64 für den JSON-Upload (die API nimmt nur application/json an). */
async function toBase64(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

const filePath = (bucket: string, path: string) =>
  `/admin/studio/files/${encodeURIComponent(bucket)}/${path.split('/').map(encodeURIComponent).join('/')}`;

/** Standard: die eigene API unter /api/admin/studio (server/api/studio.ts). */
export const apiRepo: Repo = {
  list: <T>(table: string, opts: { eq?: Filter; order?: string; ascending?: boolean; limit?: number } = {}) =>
    db<T[]>({ op: 'select', table, ...opts }),
  async get<T>(table: string, eq: Filter) {
    const rows = await db<T[]>({ op: 'select', table, eq, limit: 1 });
    return rows[0] ?? null;
  },
  insert: <T>(table: string, row: Record<string, unknown>) => db<T>({ op: 'insert', table, row }),
  async insertMany(table: string, rows: Record<string, unknown>[]) {
    if (rows.length > 0) await db({ op: 'insert', table, rows });
  },
  update: <T>(table: string, eq: Filter, patch: Record<string, unknown>) => db<T>({ op: 'update', table, eq, patch }),
  upsert: <T>(table: string, row: Record<string, unknown>, onConflict: string) =>
    db<T>({ op: 'upsert', table, row, onConflict }),
  async upsertMany(table: string, rows: Record<string, unknown>[], onConflict: string) {
    if (rows.length > 0) await db({ op: 'upsert', table, rows, onConflict });
  },
  async remove(table: string, eq: Filter) {
    await db({ op: 'delete', table, eq });
  },
  async rpc<T>(fn: string) {
    if (fn !== 'studio_month_cost_usd') throw new Error(`Unbekannte Funktion ${fn}`);
    const r = await api<{ cost_usd: number }>('/admin/studio/month-cost');
    return r.cost_usd as T;
  },
  async invoke(fn: string, body: Record<string, unknown>) {
    const path = fn === 'studio-ai' ? '/admin/studio/ai/run' : fn === 'studio-notify' ? '/admin/studio/notify' : null;
    if (!path) return null;
    try {
      await api(path, { method: 'POST', body });
      return { error: null };
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) };
    }
  },
  async uploadFile(bucket: string, path: string, file: File) {
    await api(filePath(bucket, path), {
      method: 'POST',
      body: { content_type: file.type, data: await toBase64(file) },
    });
    return path;
  },
  // Kein Ablauf wie bei Supabase nötig: der Link funktioniert nur mit Admin-Login.
  async signedUrl(bucket: string, path: string) {
    return `/api${filePath(bucket, path)}`;
  },
  async removeFile(bucket: string, path: string) {
    await api(filePath(bucket, path), { method: 'DELETE' });
  },
  async userEmail() {
    try {
      const me = await api<{ email: string }>('/admin/studio/me');
      return me.email;
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return null;
      throw e;
    }
  },
};

export let repo: Repo = apiRepo;
export function setRepo(r: Repo) {
  repo = r;
}
