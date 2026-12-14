import { repo } from './repo';
import type { NotifyEvent } from '../../supabase/functions/_shared/studio-notify-core';

/**
 * Stößt eine E-Mail an das andere Mitglied an. Bewusst „feuern und vergessen“:
 * Fehlt die Funktion oder ist der Versand aus, darf das nie die eigentliche Aktion stören.
 */
export function notify(event: NotifyEvent, topicId: string): void {
  void repo.invoke('studio-notify', { event, topic_id: topicId }).catch(() => undefined);
}
