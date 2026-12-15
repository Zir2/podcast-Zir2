export type TopicStatus = 'vorschlag' | 'angenommen' | 'in_arbeit' | 'veroeffentlicht' | 'abgelehnt';
export type ApprovalColor = 'gruen' | 'gelb' | 'rot';

export const STATUS_LABELS: Record<TopicStatus, string> = {
  vorschlag: 'Vorschlag',
  angenommen: 'Angenommen',
  in_arbeit: 'In Arbeit',
  veroeffentlicht: 'Veröffentlicht',
  abgelehnt: 'Abgelehnt',
};

export const COLOR_LABELS: Record<ApprovalColor, string> = {
  gruen: 'Passt',
  gelb: 'Änderung gewünscht',
  rot: 'Nicht dieses Thema',
};

export interface StudioMember {
  id: string;
  email: string;
  name: string;
}

export interface StudioTopic {
  id: string;
  episode_number: number | null;
  title: string;
  status: TopicStatus;
  recording_date: string | null;
  publish_date: string | null;
  summary: string | null;
  notes: string | null;
  duration_minutes: number | null;
  transcript_state: string | null;
  views_first_7_days: number | null;
  source: 'team' | 'ki' | 'import';
  created_at: string;
  updated_at: string;
  updated_by_email: string | null;
}

export type TopicDraft = Omit<StudioTopic, 'id' | 'source' | 'created_at' | 'updated_at' | 'updated_by_email'>;

export interface StudioApproval {
  topic_id: string;
  member_id: string;
  color: ApprovalColor;
  comment: string | null;
  updated_at: string;
}

export interface HistoryEntry {
  id: number;
  topic_id: string;
  action: 'angelegt' | 'geaendert' | 'geloescht' | 'freigabe';
  field: string | null;
  old_value: string | null;
  new_value: string | null;
  changed_by_email: string | null;
  changed_at: string;
}

export type ApprovalSummary = 'freigegeben' | 'klaeren' | 'offen';

/** Freigegeben erst, wenn alle Mitglieder auf Grün stehen. */
export function summarizeApprovals(
  topicId: string,
  members: StudioMember[],
  approvals: StudioApproval[],
): ApprovalSummary {
  const forTopic = approvals.filter(a => a.topic_id === topicId);
  if (forTopic.some(a => a.color !== 'gruen')) return 'klaeren';
  if (members.length > 0 && members.every(m => forTopic.some(a => a.member_id === m.id && a.color === 'gruen'))) {
    return 'freigegeben';
  }
  return 'offen';
}

export const FIELD_LABELS: Record<string, string> = {
  episode_number: 'Nummer',
  title: 'Titel',
  status: 'Status',
  recording_date: 'Aufnahme',
  publish_date: 'Veröffentlichung',
  summary: 'Worum es geht',
  notes: 'Recherche-Notizen',
  duration_minutes: 'Minuten',
  transcript_state: 'Transkript',
  views_first_7_days: 'Abrufe erste 7 Tage',
};

export type View = 'planung' | 'ideen' | 'archiv' | 'abgelehnt' | 'alle';

/** Jedes Thema landet genau in einer Ansicht (außer "Alle"). */
export function viewOf(t: Pick<StudioTopic, 'status' | 'episode_number'>): Exclude<View, 'alle'> {
  if (t.status === 'veroeffentlicht') return 'archiv';
  if (t.status === 'abgelehnt') return 'abgelehnt';
  if (t.status === 'vorschlag' && t.episode_number === null) return 'ideen';
  return 'planung';
}

/**
 * Wer den Status auf "Abgelehnt" oder "Angenommen" setzt, stimmt damit selbst ab:
 * Abgelehnt -> eigene Freigabe Rot, Angenommen -> Grün. So sieht man in der Liste, wer es war.
 */
export function approvalForStatus(status: TopicStatus): ApprovalColor | null {
  if (status === 'abgelehnt') return 'rot';
  if (status === 'angenommen') return 'gruen';
  return null;
}

/**
 * Alle Mitglieder stehen auf Rot -> das Thema gilt als abgelehnt.
 * Es wird nicht gelöscht, sondern landet im Reiter "Abgelehnt" und kann später
 * über den Status wieder aufgegriffen werden.
 */
export function allRejected(topicId: string, members: StudioMember[], approvals: StudioApproval[]): boolean {
  return members.length > 0 &&
    members.every(m => approvals.some(a => a.topic_id === topicId && a.member_id === m.id && a.color === 'rot'));
}

/**
 * Alle Mitglieder stehen auf Grün -> ein Vorschlag gilt automatisch als angenommen
 * und wandert damit von den Themenideen in die Planung.
 */
export function allApproved(topicId: string, members: StudioMember[], approvals: StudioApproval[]): boolean {
  return members.length > 0 &&
    members.every(m => approvals.some(a => a.topic_id === topicId && a.member_id === m.id && a.color === 'gruen'));
}

/**
 * Ergibt sich aus den gesammelten Ampel-Stimmen ein automatischer Statuswechsel?
 * - Alle Rot -> 'abgelehnt' (außer bei bereits veröffentlichten Folgen)
 * - War das Thema 'abgelehnt' und mindestens jemand stimmt jetzt Grün oder Gelb -> 'angenommen' (zurück in die Planung)
 * - Alle Grün bei einem 'vorschlag' -> 'angenommen' (wandert in die Planung; 'in_arbeit' bleibt erhalten)
 */
export function nextStatusAfterApprovals(
  currentStatus: TopicStatus,
  topicId: string,
  members: StudioMember[],
  approvals: StudioApproval[],
): TopicStatus | null {
  if (currentStatus === 'veroeffentlicht') return null;
  if (allRejected(topicId, members, approvals)) {
    return currentStatus === 'abgelehnt' ? null : 'abgelehnt';
  }
  const forTopic = approvals.filter(a => a.topic_id === topicId);
  if (currentStatus === 'abgelehnt' && forTopic.some(a => a.color === 'gruen' || a.color === 'gelb')) {
    return 'angenommen';
  }
  if (allApproved(topicId, members, approvals) && currentStatus === 'vorschlag') {
    return 'angenommen';
  }
  return null;
}

/** Nächste freie Folgennummer: höchste vergebene Nummer + 1. */
export function nextEpisodeNumber(topics: Pick<StudioTopic, 'episode_number'>[]): number {
  return Math.max(0, ...topics.map(t => t.episode_number ?? 0)) + 1;
}
