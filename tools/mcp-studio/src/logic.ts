/** Reine Hilfsfunktionen ohne Abhängigkeiten (werden im Haupt-Repo getestet). */

export const TOPIC_STATUS = ['vorschlag', 'angenommen', 'in_arbeit', 'veroeffentlicht', 'abgelehnt'] as const;
export const COLORS = ['gruen', 'gelb', 'rot'] as const;

/** Einfache KEY=WERT-Datei lesen. */
export function parseEnv(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return out;
}

/** Suchbegriff für PostgREST-ilike entschärfen (Kommas/Klammern brechen sonst den or-Filter). */
export function safeSearch(q: string): string {
  return q.replace(/[%_\\,()*]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100);
}

/** Nur gesetzte Felder übernehmen; leere Texte werden zu null (Feld leeren). */
export function topicPatch(input: Record<string, unknown>, allowed: readonly string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of allowed) {
    if (!(k in input) || input[k] === undefined) continue;
    const v = input[k];
    out[k] = typeof v === 'string' && v.trim() === '' && k !== 'title' ? null : typeof v === 'string' ? v.trim() : v;
  }
  return out;
}

/** Gelb und Rot brauchen einen Kommentar (wie in der Datenbank erzwungen). */
export function approvalError(color: string, comment?: string | null): string | null {
  if (!(COLORS as readonly string[]).includes(color)) return 'Farbe muss gruen, gelb oder rot sein.';
  if (color !== 'gruen' && !comment?.trim()) return 'Bei Gelb oder Rot bitte einen Kommentar angeben.';
  return null;
}

/** Gleicher Aufbau wie „Kopieren und Einfügen“ im Studio. */
export function promptText(systemPrompt: string, prompt: string): string {
  return systemPrompt.trim() ? `${systemPrompt.trim()}\n\n---\n\n${prompt}` : prompt;
}
