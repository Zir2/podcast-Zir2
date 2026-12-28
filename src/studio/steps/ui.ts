/** Gemeinsame Bausteine und Klassen der Folgen-Schritte. */
export const input = 'w-full rounded-lg bg-slate-800/80 border border-white/10 px-3 py-2 text-white text-sm focus:outline-none focus:border-cyan-400';
export const btn = 'inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium disabled:opacity-50';
export const label = 'block text-xs uppercase tracking-wide text-slate-400 mb-1';
export const card = 'rounded-2xl border border-white/10 bg-slate-900/70 p-5 space-y-4';

export function errorText(e: unknown) {
  return e && typeof e === 'object' && 'message' in e ? String((e as { message: string }).message) : 'Unbekannter Fehler';
}
