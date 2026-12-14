import { supabase } from '../lib/supabase';

/**
 * Schmale Datenzugriffs-Schicht für die Studio-Module ab Stufe 2.
 * Standard ist Supabase. Eine andere Umsetzung (z. B. für lokale Tests ohne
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
  /** Ruft eine Edge Function auf; null = in dieser Umgebung nicht verfügbar */
  invoke(fn: string, body: Record<string, unknown>): Promise<{ error: string | null } | null>;
  /** Datei in einen privaten Speicher-Bucket laden; null = hier nicht verfügbar */
  uploadFile(bucket: string, path: string, file: File): Promise<string | null>;
  /** Kurzlebiger Link (60 s) auf eine private Datei */
  signedUrl(bucket: string, path: string): Promise<string>;
  removeFile(bucket: string, path: string): Promise<void>;
  /** Abgemeldet oder lokal: E-Mail des angemeldeten Nutzers, sonst null */
  userEmail(): Promise<string | null>;
}

// Bewusst schlicht typisiert: die generischen Supabase-Typen sprengen hier den Typchecker.
interface EqQuery {
  eq(c: string, v: unknown): EqQuery;
  is(c: string, v: null): EqQuery;
}
function applyEq<Q>(q: Q, eq?: Filter): Q {
  let r = q as unknown as EqQuery;
  for (const [k, v] of Object.entries(eq ?? {})) r = v === null ? r.is(k, null) : r.eq(k, v);
  return r as unknown as Q;
}

const PAGE = 1000;

export const supabaseRepo: Repo = {
  async list<T>(table: string, opts: { eq?: Filter; order?: string; ascending?: boolean; limit?: number } = {}) {
    const rows: T[] = [];
    // Seitenweise, weil Supabase höchstens 1000 Zeilen pro Abfrage liefert
    for (let from = 0; ; from += PAGE) {
      let q = applyEq(supabase.from(table).select('*'), opts.eq);
      if (opts.order) q = q.order(opts.order, { ascending: opts.ascending ?? true });
      const to = opts.limit ? Math.min(from + PAGE, opts.limit) - 1 : from + PAGE - 1;
      const { data, error } = await q.range(from, to);
      if (error) throw error;
      rows.push(...((data ?? []) as T[]));
      if (!data || data.length < PAGE || (opts.limit && rows.length >= opts.limit)) return rows;
    }
  },
  async get<T>(table: string, eq: Filter) {
    const { data, error } = await applyEq(supabase.from(table).select('*'), eq).maybeSingle();
    if (error) throw error;
    return (data as T) ?? null;
  },
  async insert<T>(table: string, row: Record<string, unknown>) {
    const { data, error } = await supabase.from(table).insert(row).select('*').single();
    if (error) throw error;
    return data as T;
  },
  async insertMany(table: string, rows: Record<string, unknown>[]) {
    if (rows.length === 0) return;
    const { error } = await supabase.from(table).insert(rows);
    if (error) throw error;
  },
  async update<T>(table: string, eq: Filter, patch: Record<string, unknown>) {
    const { data, error } = await applyEq(supabase.from(table).update(patch), eq).select('*').single();
    if (error) throw error;
    return data as T;
  },
  async upsert<T>(table: string, row: Record<string, unknown>, onConflict: string) {
    const { data, error } = await supabase.from(table).upsert(row, { onConflict }).select('*').single();
    if (error) throw error;
    return data as T;
  },
  async upsertMany(table: string, rows: Record<string, unknown>[], onConflict: string) {
    if (rows.length === 0) return;
    const { error } = await supabase.from(table).upsert(rows, { onConflict });
    if (error) throw error;
  },
  async remove(table: string, eq: Filter) {
    const { error } = await applyEq(supabase.from(table).delete(), eq);
    if (error) throw error;
  },
  async rpc<T>(fn: string) {
    const { data, error } = await supabase.rpc(fn);
    if (error) throw error;
    return data as T;
  },
  async invoke(fn: string, body: Record<string, unknown>) {
    const { error } = await supabase.functions.invoke(fn, { body });
    if (!error) return { error: null };
    // Fehlertext der Funktion auslesen, falls vorhanden
    const ctx = (error as { context?: Response }).context;
    try {
      const j = ctx ? await ctx.json() : null;
      return { error: j?.error ?? error.message };
    } catch {
      return { error: error.message };
    }
  },
  async uploadFile(bucket: string, path: string, file: File) {
    const { error } = await supabase.storage.from(bucket).upload(path, file, { upsert: false, contentType: file.type || undefined });
    if (error) throw error;
    return path;
  },
  async signedUrl(bucket: string, path: string) {
    const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, 60);
    if (error || !data) throw error ?? new Error('Link konnte nicht erzeugt werden');
    return data.signedUrl;
  },
  async removeFile(bucket: string, path: string) {
    const { error } = await supabase.storage.from(bucket).remove([path]);
    if (error) throw error;
  },
  async userEmail() {
    const { data } = await supabase.auth.getUser();
    return data.user?.email ?? null;
  },
};

export let repo: Repo = supabaseRepo;
export function setRepo(r: Repo) {
  repo = r;
}
