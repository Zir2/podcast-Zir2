import { useState } from 'react';
import { Plus, Sparkles } from 'lucide-react';
import { api } from '../api.ts';
import { errorText } from '../data.ts';
import { aiBlocker, useAiStatus, useJob } from '../aiData.ts';
import { AiBlocker, JobLine } from './AiBits.tsx';
import { ErrorText } from './bits.tsx';
import { btnPrimary, btnSecondary, card, input } from '../ui.ts';
import type { CampaignIdea, GenerationJob } from '../../shared/ai.ts';

// Kampagnen vorschlagen lassen. Die Vorschlaege werden nicht automatisch angelegt -
// erst „Übernehmen“ legt eine Kampagne an.
export function CampaignIdeas({ projectId, projectModel, onCreated }: { projectId: string; projectModel: string | null; onCreated: () => void }) {
  const { status, reload: reloadStatus } = useAiStatus();
  const [hint, setHint] = useState('');
  const [jobId, setJobId] = useState<string | null>(null);
  const [taken, setTaken] = useState<Set<number>>(new Set());
  const [err, setErr] = useState('');
  const job = useJob(projectId, jobId, () => reloadStatus());
  const busy = job ? job.status === 'pending' || job.status === 'running' : !!jobId;
  const ideas = job?.status === 'done' ? job.result?.ideas ?? [] : [];
  const blocker = aiBlocker(status, projectModel);

  const start = async () => {
    setErr(''); setTaken(new Set());
    try {
      const r = await api<{ job: GenerationJob }>(`/projects/${projectId}/campaign-ideas`, { method: 'POST', body: { count: 3, hint } });
      setJobId(r.job.id);
    } catch (e) {
      setErr(errorText(e, 'Start fehlgeschlagen.'));
    }
  };

  const take = async (idea: CampaignIdea, i: number) => {
    setErr('');
    try {
      await api(`/projects/${projectId}/campaigns`, { method: 'POST', body: idea });
      setTaken(new Set(taken).add(i));
      onCreated();
    } catch (e) {
      setErr(errorText(e, 'Anlegen fehlgeschlagen.'));
    }
  };

  return (
    <section className={`${card} flex flex-col gap-3`} aria-label="Kampagnen vorschlagen">
      <h2 className="font-semibold">Kampagnen vorschlagen (KI)</h2>
      <label className="flex flex-col gap-1 text-sm">Wunsch (optional)
        <input className={input} value={hint} maxLength={2000} onChange={(e) => setHint(e.target.value)} placeholder="z. B. Reihe zum Jahresanfang, eher Wissen als Meinung" />
      </label>
      <button type="button" className={`${btnSecondary} self-start`} onClick={() => void start()} disabled={busy || !!blocker}>
        <Sparkles className="h-4 w-4" aria-hidden /> Drei Vorschläge holen
      </button>
      <AiBlocker text={blocker} />
      <JobLine job={job} />
      <ErrorText text={err} />
      {ideas.map((idea, i) => (
        <div key={i} className="rounded-xl border border-border bg-page p-3 flex flex-col gap-1">
          <strong>{idea.name}</strong>
          {idea.goal && <span className="text-sm">Ziel: {idea.goal}</span>}
          {idea.description && <span className="text-sm text-muted-foreground">{idea.description}</span>}
          <button type="button" className={`${btnPrimary} self-start mt-1`} onClick={() => void take(idea, i)} disabled={taken.has(i)}>
            <Plus className="h-4 w-4" aria-hidden /> {taken.has(i) ? 'Übernommen' : 'Übernehmen'}
          </button>
        </div>
      ))}
    </section>
  );
}
