import { Link } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { JOB_STATUS_LABELS, type GenerationJob } from '../../shared/ai.ts';

export function AiBlocker({ text }: { text: string }) {
  if (!text) return null;
  return (
    <p className="text-sm text-muted-foreground">
      {text} <Link to="/admin" className="text-primary">Zum Admin</Link>
    </p>
  );
}

export function JobLine({ job }: { job: GenerationJob | null }) {
  if (!job) return null;
  const busy = job.status === 'pending' || job.status === 'running';
  return (
    <p className={`text-sm flex items-center gap-2 ${job.status === 'failed' ? 'text-danger' : 'text-muted-foreground'}`} role="status">
      {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
      KI-Auftrag: {JOB_STATUS_LABELS[job.status]}{job.model ? ` (${job.model})` : ''}
      {job.status === 'failed' && job.error ? ` – ${job.error}` : ''}
    </p>
  );
}
