import { supabase } from '../lib/supabase';
import {
  ApprovalColor,
  HistoryEntry,
  StudioApproval,
  StudioMember,
  StudioTopic,
  TopicDraft,
} from './types';

export async function loadStudio(): Promise<{
  topics: StudioTopic[];
  members: StudioMember[];
  approvals: StudioApproval[];
}> {
  const [topics, members, approvals] = await Promise.all([
    supabase.from('studio_topics').select('*').order('episode_number', { ascending: false, nullsFirst: false }),
    supabase.from('studio_members').select('id, email, name').order('name'),
    supabase.from('studio_approvals').select('*'),
  ]);
  if (topics.error) throw topics.error;
  if (members.error) throw members.error;
  if (approvals.error) throw approvals.error;
  return {
    topics: topics.data as StudioTopic[],
    members: members.data as StudioMember[],
    approvals: approvals.data as StudioApproval[],
  };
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
  const { data, error } = await supabase
    .from('studio_topics')
    .insert({ ...clean(draft), source: 'team' })
    .select('*')
    .single();
  if (error) throw error;
  return data as StudioTopic;
}

export async function updateTopic(id: string, draft: TopicDraft): Promise<StudioTopic> {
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
  const { error } = await supabase
    .from('studio_approvals')
    .delete()
    .eq('topic_id', topicId)
    .eq('member_id', memberId);
  if (error) throw error;
}

export async function loadHistory(topicId: string): Promise<HistoryEntry[]> {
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
  const tables = ['studio_members', 'studio_topics', 'studio_approvals', 'studio_topic_history'] as const;
  const result: Record<string, unknown> = { exported_at: new Date().toISOString() };
  for (const t of tables) {
    const { data, error } = await supabase.from(t).select('*');
    if (error) throw error;
    result[t] = data;
  }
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
