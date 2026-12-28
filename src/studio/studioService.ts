import { repo } from './repo';
import { notify } from './notify';
import {
  ApprovalColor,
  HistoryEntry,
  StudioApproval,
  StudioMember,
  StudioTopic,
  TopicDraft,
  numberAfterApproval,
} from './types';

/** Lädt alle Zeilen einer Tabelle (die API liefert bis zu 20.000 auf einmal). */
export async function fetchAllRows<T>(table: string, orderColumn = 'created_at'): Promise<T[]> {
  return repo.list<T>(table, { order: orderColumn, ascending: true });
}

export async function loadStudio(): Promise<{
  topics: StudioTopic[];
  members: StudioMember[];
  approvals: StudioApproval[];
}> {
  // /me legt beim ersten Besuch das eigene Studio-Mitglied an, damit die
  // Freigabe-Spalte sofort da ist.
  await repo.userEmail();
  const [topics, members, approvals] = await Promise.all([
    fetchAllRows<StudioTopic>('studio_topics'),
    fetchAllRows<StudioMember>('studio_members', 'name'),
    fetchAllRows<StudioApproval>('studio_approvals', 'updated_at'),
  ]);
  return { topics, members, approvals };
}

function clean(draft: TopicDraft): TopicDraft {
  const emptyToNull = (v: string | null) => (v && v.trim() ? v.trim() : null);
  return {
    ...draft,
    title: draft.title.trim(),
    summary: emptyToNull(draft.summary),
    notes: emptyToNull(draft.notes),
    transcript_state: emptyToNull(draft.transcript_state),
    recording_date: draft.recording_date || null,
    publish_date: draft.publish_date || null,
  };
}

export async function createTopic(draft: TopicDraft, source: 'team' | 'ki' = 'team'): Promise<StudioTopic> {
  return repo.insert<StudioTopic>('studio_topics', { ...clean(draft), source });
}

export async function updateTopic(id: string, draft: TopicDraft): Promise<StudioTopic> {
  return repo.update<StudioTopic>('studio_topics', { id }, { ...clean(draft) });
}

/**
 * Vergibt die nächste freie Folgennummer, sobald alle auf „Passt“ stehen.
 * Liest dafür alle Themen frisch, damit zwei Freigaben nicht dieselbe Nummer bekommen.
 */
export async function assignNumberIfApproved(
  topic: StudioTopic,
  members: StudioMember[],
  approvals: StudioApproval[],
): Promise<StudioTopic | null> {
  const all = await repo.list<Pick<StudioTopic, 'episode_number'>>('studio_topics');
  const nr = numberAfterApproval(topic, all, members, approvals);
  if (nr === null) return null;
  return repo.update<StudioTopic>('studio_topics', { id: topic.id }, { episode_number: nr });
}

export async function deleteTopic(id: string): Promise<void> {
  await repo.remove('studio_topics', { id });
}

/** Setzt die eigene Freigabe. Der Server lässt nur die eigene Spalte zu. */
export async function setApproval(
  topicId: string,
  memberId: string,
  color: ApprovalColor,
  comment: string,
): Promise<StudioApproval> {
  const data = await repo.upsert<StudioApproval>(
    'studio_approvals',
    {
      topic_id: topicId,
      member_id: memberId,
      color,
      comment: comment.trim() || null,
      updated_at: new Date().toISOString(),
    },
    'topic_id,member_id',
  );
  if (color !== 'gruen') notify('freigabe', topicId);
  return data;
}

export async function clearApproval(topicId: string, memberId: string): Promise<void> {
  await repo.remove('studio_approvals', { topic_id: topicId, member_id: memberId });
}

export async function loadHistory(topicId: string): Promise<HistoryEntry[]> {
  return repo.list<HistoryEntry>('studio_topic_history', {
    eq: { topic_id: topicId },
    order: 'changed_at',
    ascending: false,
    limit: 100,
  });
}

/** Vollständige Sicherung aller Studio-Tabellen. */
export async function exportAll(): Promise<Record<string, unknown>> {
  const tables: [string, string][] = [
    ['studio_members', 'created_at'],
    ['studio_topics', 'created_at'],
    ['studio_approvals', 'updated_at'],
    ['studio_topic_history', 'id'],
  ];
  const result: Record<string, unknown> = { exported_at: new Date().toISOString() };
  const counts: Record<string, number> = {};
  for (const [t, order] of tables) {
    const rows = await fetchAllRows(t, order);
    result[t] = rows;
    counts[t] = rows.length;
  }
  result.row_counts = counts;
  return result;
}

export function topicsToCsv(topics: StudioTopic[]): string {
  const cols: (keyof StudioTopic)[] = [
    'episode_number', 'title', 'status', 'recording_date', 'publish_date', 'summary',
    'notes', 'duration_minutes', 'transcript_state', 'views_first_7_days', 'source', 'updated_at',
  ];
  const esc = (v: unknown) => {
    if (v === null || v === undefined) return '';
    let s = String(v);
    // Schutz vor Formel-Ausführung beim Öffnen in Excel
    if (/^[=+\-@]/.test(s)) s = `'${s}`;
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [cols.join(';'), ...topics.map(t => cols.map(c => esc(t[c])).join(';'))];
  return '﻿' + lines.join('\r\n');
}

export function download(filename: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
