/**
 * Reine Logik der Benachrichtigung (ohne Netzwerk), damit sie testbar ist.
 * Bewusst nur Text-Mails: kein HTML, also keine Einschleusung über Thementitel.
 */
export type NotifyEvent = 'freigabe' | 'paket';
export interface NotifyMember { email: string; name: string }

export const isNotifyEvent = (v: unknown): v is NotifyEvent => v === 'freigabe' || v === 'paket';

/** Empfänger sind alle Mitglieder außer dem Auslöser selbst. */
export function recipients(members: NotifyMember[], senderEmail: string): NotifyMember[] {
  const me = senderEmail.trim().toLowerCase();
  return members.filter(m => m.email && m.email.trim().toLowerCase() !== me);
}

/** Zeilenumbrüche und Steuerzeichen aus dem Betreff entfernen (Header-Schutz), Länge begrenzen. */
export const oneLine = (s: string, max = 120) =>
  // eslint-disable-next-line no-control-regex
  s.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

const COLOR_WORD: Record<string, string> = { gelb: 'Gelb (Rückfrage)', rot: 'Rot (abgelehnt)' };

export function buildMail(input: {
  event: NotifyEvent; topicTitle: string; topicId: string; senderName: string;
  color?: string | null; comment?: string | null; siteUrl?: string | null;
}): { subject: string; text: string } | null {
  const title = oneLine(input.topicTitle || 'Ohne Titel');
  const who = oneLine(input.senderName || 'Jemand', 60);
  const base = (input.siteUrl || '').replace(/\/+$/, '');
  const link = base ? `${base}/admin/studio/folge/${input.topicId}` : `Studio > Thema „${title}“`;
  if (input.event === 'freigabe') {
    const word = input.color ? COLOR_WORD[input.color] : undefined;
    if (!word) return null; // Grün braucht keine Mail
    const comment = input.comment?.trim() ? `\nKommentar: ${input.comment.trim().slice(0, 1000)}\n` : '';
    return {
      subject: oneLine(`Studio: ${who} hat „${title}“ auf ${word.split(' ')[0]} gesetzt`),
      text: `${who} hat das Thema „${title}“ auf ${word} gesetzt.\n${comment}\nZum Thema: ${link}\n\nDiese Mail kommt aus dem Podcast-Studio. Abschalten: Studio > Einstellungen.`,
    };
  }
  return {
    subject: oneLine(`Studio: Recherche-Paket für „${title}“ ist fertig`),
    text: `${who} hat das Recherche-Paket für „${title}“ fertiggestellt. Leitfaden und Fakten stehen bereit.\n\nZum Thema: ${link}\n\nDiese Mail kommt aus dem Podcast-Studio. Abschalten: Studio > Einstellungen.`,
  };
}
