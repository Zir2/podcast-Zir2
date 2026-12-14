import { supabase } from '../lib/supabase';
import {
  ApprovalColor,
  HistoryEntry,
  StudioApproval,
  StudioMember,
  StudioTopic,
  TopicDraft,
} from './types';
import { DEMO_MODE, demoService, demoWho } from './demo';

const PAGE_SIZE = 1000;

/**
 * Lädt alle Zeilen einer Tabelle seitenweise. Supabase liefert pro Abfrage
 * standardmäßig höchstens 1000 Zeilen; ohne Seiten würden Daten fehlen.
 */
export async function fetchAllRows<T>(
  table: string,
  columns = '*',
  orderColumn = 'created_at',
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase
      .from(table)
      .select(columns)
      .order(orderColumn, { ascending: true })
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    rows.push(...((data ?? []) as T[]));
    if (!data || data.length < PAGE_SIZE) return rows;
  }
}

export async function loadStudio(): Promise<{
  topics: StudioTopic[];
  members: StudioMember[];
  approvals: StudioApproval[];
}> {
  if (DEMO_MODE) return demoService.loadStudio();
  const [topics, members, approvals] = await Promise.all([
    fetchAllRows<StudioTopic>('studio_topics'),
    fetchAllRows<StudioMember>('studio_members', 'id, email, name', 'name'),
    fetchAllRows<StudioApproval>('studio_approvals', '*', 'updated_at'),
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

export async function createTopic(draft: TopicDraft): Promise<StudioTopic> {
  if (DEMO_MODE) return demoService.createTopic(clean(draft), demoWho());
  const { data, error } = await supabase
    .from('studio_topics')
    .insert({ ...clean(draft), source: 'team' })
    .select('*')
    .single();
  if (error) throw error;
  return data as StudioTopic;
}

export async function updateTopic(id: string, draft: TopicDraft): Promise<StudioTopic> {
  if (DEMO_MODE) return demoService.updateTopic(id, clean(draft), demoWho());
  const { data, error } = await supabase
    .from('studio_topics')
    .update(clean(draft))
    .eq('id', id)
    .select('*')
    .single();
  if (error) throw error;
  return data as StudioTopic;
}

export async function deleteTopic(id: string): Promise<void> {
  if (DEMO_MODE) return demoService.deleteTopic(id, demoWho());
  const { error } = await supabase.from('studio_topics').delete().eq('id', id);
  if (error) throw error;
}

/** Setzt die eigene Freigabe. RLS verhindert, dass jemand die Spalte des anderen ändert. */
export async function setApproval(
  topicId: string,
  memberId: string,
  color: ApprovalColor,
  comment: string,
): Promise<StudioApproval> {
  if (DEMO_MODE) return demoService.setApproval(topicId, memberId, color, comment, demoWho());
  const { data, error } = await supabase
    .from('studio_approvals')
    .upsert(
      {
        topic_id: topicId,
        member_id: memberId,
        color,
        comment: comment.trim() || null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'topic_id,member_id' },
    )
    .select('*')
    .single();
  if (error) throw error;
  return data as StudioApproval;
}

export async function clearApproval(topicId: string, memberId: string): Promise<void> {
  if (DEMO_MODE) return demoService.clearApproval(topicId, memberId, demoWho());
  const { error } = await supabase
    .from('studio_approvals')
    .delete()
    .eq('topic_id', topicId)
    .eq('member_id', memberId);
  if (error) throw error;
}

export async function loadHistory(topicId: string): Promise<HistoryEntry[]> {
  if (DEMO_MODE) return demoService.loadHistory(topicId);
  const { data, error } = await supabase
    .from('studio_topic_history')
    .select('*')
    .eq('topic_id', topicId)
    .order('changed_at', { ascending: false })
    .limit(100);
  if (error) throw error;
  return data as HistoryEntry[];
}

/** Vollständige Sicherung aller Studio-Tabellen. */
export async function exportAll(): Promise<Record<string, unknown>> {
  if (DEMO_MODE) return demoService.exportAll();
  const tables: [string, string][] = [
    ['studio_members', 'created_at'],
    ['studio_topics', 'created_at'],
    ['studio_approvals', 'updated_at'],
    ['studio_topic_history', 'id'],
  ];
  const result: Record<string, unknown> = { exported_at: new Date().toISOString() };
  const counts: Record<string, number> = {};
  for (const [t, order] of tables) {
    const rows = await fetchAllRows(t, '*', order);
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
