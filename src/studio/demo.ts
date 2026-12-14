/**
 * Lokaler Demo-Modus für den Redaktionsplan.
 *
 * Zum Anschauen und Ausprobieren ohne Login und ohne Studio-Tabellen in Supabase.
 * Daten: der bisherige Redaktionsplan aus supabase/seed/studio_import_redaktionsplan.sql,
 * Änderungen bleiben nur im Browser (localStorage), nichts geht an Supabase.
 *
 * Aktiv NUR, wenn beides gilt:
 *   1. Entwicklungsserver (`npm run dev`) – im Produktions-Build ist
 *      import.meta.env.DEV fest `false`, der Demo-Code fällt dort komplett weg.
 *   2. In der lokalen .env steht VITE_STUDIO_DEMO=1.
 */
import type {
  ApprovalColor,
  HistoryEntry,
  StudioApproval,
  StudioMember,
  StudioTopic,
  TopicDraft,
} from './types';

export const DEMO_MODE = import.meta.env.DEV && import.meta.env.VITE_STUDIO_DEMO === '1';

const STORE_KEY = 'studio-demo-v1';

export const DEMO_MEMBERS: StudioMember[] = [
  { id: 'demo-patrick', email: 'patrick@demo.local', name: 'Patrick' },
  { id: 'demo-tobias', email: 'tobias@demo.local', name: 'Tobias' },
];

interface DemoState {
  topics: StudioTopic[];
  approvals: StudioApproval[];
  history: HistoryEntry[];
  nextHistoryId: number;
}

/**
 * Liest die Werte aus den INSERT-Zeilen der Seed-Datei.
 * Erwartetes Format pro Eintrag: INSERT INTO studio_topics (spalten) SELECT werte WHERE ...
 */
export function parseSeedSql(sql: string): Partial<StudioTopic>[] {
  const rows: Partial<StudioTopic>[] = [];
  const header = /INSERT INTO studio_topics \(([^)]*)\)\s*SELECT\s/g;
  let m: RegExpExecArray | null;
  while ((m = header.exec(sql))) {
    const cols = m[1].split(',').map(c => c.trim());
    let i = header.lastIndex;
    const values: unknown[] = [];
    while (values.length < cols.length) {
      while (/[\s,]/.test(sql[i])) i++;
      if (sql.startsWith('NULL', i)) {
        values.push(null);
        i += 4;
      } else if (sql[i] === "'") {
        let s = '';
        i++;
        for (;;) {
          if (sql[i] === "'" && sql[i + 1] === "'") { s += "'"; i += 2; }
          else if (sql[i] === "'") { i++; break; }
          else if (i >= sql.length) throw new Error('Seed: Zeichenkette nicht beendet');
          else s += sql[i++];
        }
        values.push(s);
      } else {
        const num = /^-?\d+(\.\d+)?/.exec(sql.slice(i, i + 30));
        if (!num) throw new Error(`Seed: unerwarteter Wert bei Position ${i}`);
        values.push(Number(num[0]));
        i += num[0].length;
      }
    }
    rows.push(Object.fromEntries(cols.map((c, k) => [c, values[k]])) as Partial<StudioTopic>);
    header.lastIndex = i;
  }
  return rows;
}

function save(state: DemoState) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(state));
  } catch {
    // Speicher voll oder gesperrt: Demo läuft im Speicher weiter
  }
}

let cache: DemoState | null = null;

async function state(): Promise<DemoState> {
  if (cache) return cache;
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) return (cache = JSON.parse(raw) as DemoState);
  } catch {
    // kaputter Eintrag: neu aus der Seed-Datei aufbauen
  }
  const sql = (await import('../../supabase/seed/studio_import_redaktionsplan.sql?raw')).default;
  const now = new Date().toISOString();
  const topics = parseSeedSql(sql).map((r, k) => ({
    episode_number: null, summary: null, notes: null, recording_date: null, publish_date: null,
    duration_minutes: null, transcript_state: null, views_first_7_days: null,
    ...r,
    id: `demo-${k + 1}`,
    source: 'import',
    created_at: now,
    updated_at: now,
    updated_by_email: null,
  })) as StudioTopic[];
  cache = { topics, approvals: [], history: [], nextHistoryId: 1 };
  save(cache);
  return cache;
}

/** Setzt die Demo-Daten auf den Stand der Seed-Datei zurück. */
export function resetDemo() {
  cache = null;
  try { localStorage.removeItem(STORE_KEY); } catch { /* egal */ }
}

function log(s: DemoState, entry: Omit<HistoryEntry, 'id' | 'changed_at' | 'changed_by_email'>, who: string) {
  s.history.push({ ...entry, id: s.nextHistoryId++, changed_at: new Date().toISOString(), changed_by_email: who });
}

export const demoService = {
  async loadStudio() {
    const s = await state();
    return { topics: [...s.topics], members: DEMO_MEMBERS, approvals: [...s.approvals] };
  },

  async createTopic(draft: TopicDraft, who: string): Promise<StudioTopic> {
    const s = await state();
    const now = new Date().toISOString();
    const topic: StudioTopic = {
      ...draft, id: `demo-neu-${Date.now()}`, source: 'team', created_at: now, updated_at: now, updated_by_email: who,
    };
    s.topics.push(topic);
    log(s, { topic_id: topic.id, action: 'angelegt', field: null, old_value: null, new_value: topic.title }, who);
    save(s);
    return topic;
  },

  async updateTopic(id: string, draft: TopicDraft, who: string): Promise<StudioTopic> {
    const s = await state();
    const old = s.topics.find(t => t.id === id);
    if (!old) throw new Error('Thema nicht gefunden');
    const next: StudioTopic = { ...old, ...draft, updated_at: new Date().toISOString(), updated_by_email: who };
    for (const key of Object.keys(draft) as (keyof TopicDraft)[]) {
      if (String(old[key] ?? '') !== String(next[key] ?? '')) {
        log(s, {
          topic_id: id, action: 'geaendert', field: key,
          old_value: old[key] === null ? null : String(old[key]),
          new_value: next[key] === null ? null : String(next[key]),
        }, who);
      }
    }
    s.topics = s.topics.map(t => (t.id === id ? next : t));
    save(s);
    return next;
  },

  async deleteTopic(id: string, who: string): Promise<void> {
    const s = await state();
    const old = s.topics.find(t => t.id === id);
    s.topics = s.topics.filter(t => t.id !== id);
    s.approvals = s.approvals.filter(a => a.topic_id !== id);
    log(s, { topic_id: id, action: 'geloescht', field: null, old_value: old?.title ?? null, new_value: null }, who);
    save(s);
  },

  async setApproval(topicId: string, memberId: string, color: ApprovalColor, comment: string, who: string) {
    const s = await state();
    const approval: StudioApproval = {
      topic_id: topicId, member_id: memberId, color, comment: comment.trim() || null, updated_at: new Date().toISOString(),
    };
    s.approvals = [...s.approvals.filter(a => !(a.topic_id === topicId && a.member_id === memberId)), approval];
    log(s, { topic_id: topicId, action: 'freigabe', field: memberId, old_value: null, new_value: color }, who);
    save(s);
    return approval;
  },

  async clearApproval(topicId: string, memberId: string, who: string) {
    const s = await state();
    s.approvals = s.approvals.filter(a => !(a.topic_id === topicId && a.member_id === memberId));
    log(s, { topic_id: topicId, action: 'freigabe', field: memberId, old_value: null, new_value: 'zurückgenommen' }, who);
    save(s);
  },

  async loadHistory(topicId: string): Promise<HistoryEntry[]> {
    const s = await state();
    return s.history.filter(h => h.topic_id === topicId).sort((a, b) => b.id - a.id).slice(0, 100);
  },

  async exportAll(): Promise<Record<string, unknown>> {
    const s = await state();
    return {
      exported_at: new Date().toISOString(),
      demo: true,
      studio_members: DEMO_MEMBERS,
      studio_topics: s.topics,
      studio_approvals: s.approvals,
      studio_topic_history: s.history,
    };
  },
};

/** Wer im Demo-Modus gerade „ist“ (Patrick oder Tobias), damit man beide Freigaben testen kann. */
let demoMemberId = DEMO_MEMBERS[0].id;
export const getDemoMemberId = () => demoMemberId;
export const setDemoMemberId = (id: string) => { demoMemberId = id; };
export const demoWho = () => DEMO_MEMBERS.find(m => m.id === demoMemberId)?.email ?? 'demo';
