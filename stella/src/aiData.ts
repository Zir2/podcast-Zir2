import { useEffect, useState } from 'react';
import { api } from './api.ts';
import { useLoad } from './data.ts';
import { fmtUsd, type AiStatus, type GenerationJob } from '../shared/ai.ts';

// KI-Status (Schluessel gesetzt? Modell? Grenze?) fuer Knoepfe und Hinweise.
export function useAiStatus() {
  const r = useLoad<AiStatus>('/admin/ai-status');
  return { status: r.data, reload: r.reload };
}

// Fragt einen laufenden Auftrag ab, bis er fertig ist (kein SSE, Spec-Abweichung).
export function useJob(projectId: string | undefined, jobId: string | null, onDone?: (job: GenerationJob) => void) {
  const [job, setJob] = useState<GenerationJob | null>(null);
  useEffect(() => {
    if (!projectId || !jobId) return;
    let alive = true;
    let timer = 0;
    const tick = async () => {
      try {
        const r = await api<{ job: GenerationJob }>(`/projects/${projectId}/jobs/${jobId}`);
        if (!alive) return;
        setJob(r.job);
        if (r.job.status === 'done' || r.job.status === 'failed') {
          onDone?.(r.job);
          return;
        }
      } catch {
        // naechster Versuch
      }
      if (alive) timer = window.setTimeout(() => void tick(), 1500);
    };
    void tick();
    return () => { alive = false; window.clearTimeout(timer); };
    // onDone bewusst nicht in den Abhaengigkeiten: neuer Auftrag = neue Abfrage.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, jobId]);
  return job;
}

// Warum KI-Vorschlaege gerade nicht gehen - vor dem Klick, nicht danach.
export function aiBlocker(status: AiStatus | null, projectModel?: string | null): string {
  if (!status) return '';
  if (!status.openrouter) return 'KI-Vorschläge brauchen OPENROUTER_API_KEY bei Stella. Bis dahin: Prompts zum Kopieren am Beitrag nutzen.';
  if (!projectModel?.trim() && !status.default_model) return 'Noch kein KI-Modell gewählt – unter Admin ein Standardmodell eintragen.';
  if (status.monthly_limit_usd <= 0) return 'Die Monatsgrenze für KI steht auf 0 – unter Admin erhöhen.';
  if (status.month_cost_usd >= status.monthly_limit_usd) return `Monatsgrenze erreicht (${fmtUsd(status.month_cost_usd)} von ${fmtUsd(status.monthly_limit_usd)}).`;
  return '';
}

