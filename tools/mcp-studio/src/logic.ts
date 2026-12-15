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

/** Suchbegriff aufräumen: Satzzeichen raus, Leerraum zusammenfassen, Länge begrenzen. */
export function safeSearch(q: string): string {
  return q.replace(/[%_\\,()*]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100);
}

/** Enthält einer der Texte den Suchbegriff (ohne Groß/Klein)? */
export function matchesSearch(q: string, ...fields: unknown[]): boolean {
  const s = safeSearch(q).toLowerCase();
  if (!s) return true;
  return fields.some(f => typeof f === 'string' && f.toLowerCase().includes(s));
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

/** Automatischer Statuswechsel, wenn alle Mitglieder auf Grün/Rot stehen oder ein abgelehntes Thema reaktiviert wird. */
export function nextTopicStatus(
  currentStatus: (typeof TOPIC_STATUS)[number],
  memberIds: readonly string[],
  approvals: readonly { member_id: string; color: string }[],
): (typeof TOPIC_STATUS)[number] | null {
  if (memberIds.length === 0 || currentStatus === 'veroeffentlicht') return null;
  const allMatch = (c: string) => memberIds.every(id => approvals.some(a => a.member_id === id && a.color === c));
  if (allMatch('rot')) return currentStatus === 'abgelehnt' ? null : 'abgelehnt';
  if (currentStatus === 'abgelehnt' && approvals.some(a => a.color === 'gruen' || a.color === 'gelb')) return 'angenommen';
  if (allMatch('gruen') && currentStatus === 'vorschlag') return 'angenommen';
  return null;
}

/** Gleicher Aufbau wie „Kopieren und Einfügen“ im Studio. */
export function promptText(systemPrompt: string, prompt: string): string {
  return systemPrompt.trim() ? `${systemPrompt.trim()}\n\n---\n\n${prompt}` : prompt;
}
