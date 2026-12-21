import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { api } from '../api.ts';
import { errorText, fmtDate, useLoad, useProject } from '../data.ts';
import { CampaignIdeas } from '../components/CampaignIdeas.tsx';
import { ErrorText } from '../components/bits.tsx';
import { btnPrimary, card, input } from '../ui.ts';
import { CAMPAIGN_STATUS_LABELS, type Campaign } from '../../shared/planning.ts';

export function CampaignsPage() {
  const { id } = useParams();
  const { data, error, reload } = useLoad<{ campaigns: Campaign[] }>(`/projects/${id}/campaigns`);
  const { project } = useProject(id);
  const [name, setName] = useState('');
  const [startsOn, setStartsOn] = useState('');
  const [err, setErr] = useState('');

  const create = async (e: FormEvent) => {
    e.preventDefault();
    setErr('');
    try {
      await api(`/projects/${id}/campaigns`, { method: 'POST', body: { name, starts_on: startsOn || null } });
      setName(''); setStartsOn('');
      reload();
    } catch (ex) {
      setErr(errorText(ex, 'Anlegen fehlgeschlagen.'));
    }
  };

  return (
    <div className="flex flex-col gap-6 max-w-3xl">
      <h1 className="text-2xl font-semibold">Kampagnen</h1>
      <ErrorText text={error} />
      <section className={card}>
        {!data ? <p className="text-muted-foreground">Lädt …</p> : data.campaigns.length === 0 ? (
          <p className="text-muted-foreground">Noch keine Kampagne. Beim Podcast ist eine Kampagne meist eine Folge.</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {data.campaigns.map((k) => (
              <li key={k.id}>
                <Link to={`/p/${id}/kampagnen/${k.id}`} className="flex items-center justify-between gap-3 rounded-lg px-3 min-h-[44px] hover:bg-muted">
                  <span className="font-medium truncate">{k.name}</span>
                  <span className="text-sm text-muted-foreground shrink-0">
                    {CAMPAIGN_STATUS_LABELS[k.status]} · ab {fmtDate(k.starts_on)} · {k.post_count ?? 0} Beiträge
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      <form onSubmit={create} className={`${card} flex flex-col gap-3`} aria-label="Neue Kampagne">
        <h2 className="font-semibold">Neue Kampagne</h2>
        <label className="flex flex-col gap-1 text-sm">Name
          <input className={input} required maxLength={200} value={name} onChange={(e) => setName(e.target.value)} placeholder="z. B. Folge #33" />
        </label>
        <label className="flex flex-col gap-1 text-sm">Start (optional)
          <input className={input} type="date" value={startsOn} onChange={(e) => setStartsOn(e.target.value)} />
        </label>
        <ErrorText text={err} />
        <button type="submit" className={`${btnPrimary} self-start`}><Plus className="h-4 w-4" aria-hidden /> Anlegen</button>
      </form>
      <CampaignIdeas projectId={id!} projectModel={project?.llm_model ?? null} onCreated={reload} />
    </div>
  );
}
