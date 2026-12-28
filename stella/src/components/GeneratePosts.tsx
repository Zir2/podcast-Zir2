import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { api } from '../api.ts';
import { errorText } from '../data.ts';
import { aiBlocker, useAiStatus, useJob } from '../aiData.ts';
import { AiBlocker, JobLine } from './AiBits.tsx';
import { ErrorText } from './bits.tsx';
import { btnSecondary, input } from '../ui.ts';
import type { GenerationJob } from '../../shared/ai.ts';

// Beitraege fuer eine Kampagne vorschlagen lassen (OpenRouter). Ergebnis landet als
// „Idee“ in der Kampagne - erst als Entwurf erscheint es unter „Zu posten“.
export function GeneratePosts({ projectId, campaignId, projectModel, onDone }: { projectId: string; campaignId: string; projectModel: string | null; onDone: () => void }) {
  const { status, reload: reloadStatus } = useAiStatus();
  const [count, setCount] = useState(5);
  const [jobId, setJobId] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const [doneMsg, setDoneMsg] = useState('');
  const job = useJob(projectId, jobId, (j: GenerationJob) => {
    if (j.status === 'done') {
      setDoneMsg(`${j.result?.post_ids?.length ?? 0} Vorschläge als „Idee“ angelegt. Öffnen, anpassen und auf „Entwurf“ setzen, dann stehen sie unter „Zu posten“.`);
      onDone();
    }
    reloadStatus();
  });
  const busy = job ? job.status === 'pending' || job.status === 'running' : !!jobId;
  const blocker = aiBlocker(status, projectModel);

  const start = async () => {
    setErr(''); setDoneMsg('');
    try {
      const r = await api<{ job: GenerationJob }>(`/projects/${projectId}/campaigns/${campaignId}/generate-posts`, { method: 'POST', body: { count } });
      setJobId(r.job.id);
    } catch (e) {
      setErr(errorText(e, 'Start fehlgeschlagen.'));
    }
  };

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-border bg-page p-3" aria-label="Beiträge vorschlagen">
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-sm">Anzahl
          <input className={`${input} w-24`} type="number" min={1} max={20} value={count} onChange={(e) => setCount(Math.max(1, Math.min(20, Number(e.target.value) || 1)))} />
        </label>
        <button type="button" className={btnSecondary} onClick={() => void start()} disabled={busy || !!blocker}>
          <Sparkles className="h-4 w-4" aria-hidden /> Beiträge vorschlagen (KI)
        </button>
      </div>
      <p className="text-xs text-muted-foreground">Nutzt Ziel und Beschreibung der Kampagne, das Markenprofil und die Plattformen deiner Kanäle.</p>
      <AiBlocker text={blocker} />
      <JobLine job={job} />
      {doneMsg && <p className="text-sm text-success">{doneMsg}</p>}
      <ErrorText text={err} />
    </div>
  );
}
