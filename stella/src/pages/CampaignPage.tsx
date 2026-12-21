import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Plus, Save, Trash2 } from 'lucide-react';
import { api } from '../api.ts';
import { errorText, fmtDateTime, useChannels, useLoad, useProject } from '../data.ts';
import { GeneratePosts } from '../components/GeneratePosts.tsx';
import { ChannelTag, ErrorText, StatusChip } from '../components/bits.tsx';
import { btnPrimary, btnSecondary, card, input } from '../ui.ts';
import { CAMPAIGN_STATUSES, CAMPAIGN_STATUS_LABELS, type Campaign, type CampaignStatus, type Post } from '../../shared/planning.ts';

export function CampaignPage() {
  const { id, cid } = useParams();
  const navigate = useNavigate();
  const camp = useLoad<{ campaign: Campaign }>(`/projects/${id}/campaigns/${cid}`);
  const posts = useLoad<{ posts: Post[] }>(`/projects/${id}/posts?campaign_id=${cid}`);
  const { channels, colors } = useChannels(id);
  const { project } = useProject(id);
  const [form, setForm] = useState<Campaign | null>(null);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => { if (camp.data) setForm(camp.data.campaign); }, [camp.data]);

  if (camp.error) return <ErrorText text={camp.error} />;
  if (!form) return <p className="text-muted-foreground">Lädt …</p>;

  const save = async () => {
    setErr(''); setMsg('');
    try {
      const r = await api<{ campaign: Campaign }>(`/projects/${id}/campaigns/${cid}`, {
        method: 'PATCH',
        body: { name: form.name, goal: form.goal, description: form.description, status: form.status, starts_on: form.starts_on, ends_on: form.ends_on },
      });
      setForm({ ...r.campaign, asset_count: form.asset_count });
      setMsg('Gespeichert.');
    } catch (e) {
      setErr(errorText(e, 'Speichern fehlgeschlagen.'));
    }
  };

  // Grund vor dem Klick nennen (Spec 4.3).
  const deleteBlocked = form.asset_count ? `An der Kampagne hängen ${form.asset_count === 1 ? 'ein Medium' : `${form.asset_count} Medien`} – zuerst in der Mediathek aufräumen.` : '';
  const remove = async () => {
    if (!window.confirm(`Kampagne „${form.name}“ löschen? Ihre Beiträge bleiben erhalten und verlieren nur die Zuordnung.`)) return;
    try {
      await api(`/projects/${id}/campaigns/${cid}`, { method: 'DELETE' });
      navigate(`/p/${id}/kampagnen`);
    } catch (e) {
      setErr(errorText(e, 'Löschen fehlgeschlagen.'));
    }
  };

  const newPost = async () => {
    try {
      const r = await api<{ post: Post }>(`/projects/${id}/posts`, { method: 'POST', body: { campaign_id: cid, status: 'draft' } });
      navigate(`/p/${id}/beitrag/${r.post.id}`);
    } catch (e) {
      setErr(errorText(e, 'Anlegen fehlgeschlagen.'));
    }
  };

  const set = (patch: Partial<Campaign>) => setForm({ ...form, ...patch });
  const chName = (cid2: string | null) => channels.find((c) => c.id === cid2)?.name;

  return (
    <div className="flex flex-col gap-6 max-w-3xl">
      <Link to={`/p/${id}/kampagnen`} className="text-sm text-primary">← Alle Kampagnen</Link>
      <section className={`${card} flex flex-col gap-3`} aria-label="Kampagne">
        <label className="flex flex-col gap-1 text-sm">Name
          <input className={input} value={form.name} maxLength={200} onChange={(e) => set({ name: e.target.value })} />
        </label>
        <label className="flex flex-col gap-1 text-sm">Ziel
          <input className={input} value={form.goal} maxLength={2000} onChange={(e) => set({ goal: e.target.value })} />
        </label>
        <label className="flex flex-col gap-1 text-sm">Beschreibung
          <textarea className={`${input} py-2`} rows={3} value={form.description} onChange={(e) => set({ description: e.target.value })} />
        </label>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="flex flex-col gap-1 text-sm">Status
            <select className={input} value={form.status} onChange={(e) => set({ status: e.target.value as CampaignStatus })}>
              {CAMPAIGN_STATUSES.map((s) => <option key={s} value={s}>{CAMPAIGN_STATUS_LABELS[s]}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm">Start
            <input className={input} type="date" value={form.starts_on ?? ''} onChange={(e) => set({ starts_on: e.target.value || null })} />
          </label>
          <label className="flex flex-col gap-1 text-sm">Ende
            <input className={input} type="date" value={form.ends_on ?? ''} onChange={(e) => set({ ends_on: e.target.value || null })} />
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className={btnPrimary} onClick={() => void save()}><Save className="h-4 w-4" aria-hidden /> Speichern</button>
          <button type="button" className={btnSecondary} onClick={() => void remove()} disabled={!!deleteBlocked} title={deleteBlocked || undefined}>
            <Trash2 className="h-4 w-4" aria-hidden /> Löschen
          </button>
          <Link to={`/p/${id}/assets?k=${cid}`} className="text-sm text-primary min-h-[44px] inline-flex items-center">Medien der Kampagne ({form.asset_count ?? 0})</Link>
          {msg && <span className="text-sm text-success">{msg}</span>}
          <ErrorText text={err} />
        </div>
        {deleteBlocked && <p className="text-xs text-muted-foreground">{deleteBlocked}</p>}
      </section>

      <section className={`${card} flex flex-col gap-2`} aria-label="Beiträge der Kampagne">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Beiträge</h2>
          <button type="button" className={btnSecondary} onClick={() => void newPost()}><Plus className="h-4 w-4" aria-hidden /> Neuer Beitrag</button>
        </div>
        <GeneratePosts projectId={id!} campaignId={cid!} projectModel={project?.llm_model ?? null} onDone={posts.reload} />
        {posts.data?.posts.length === 0 && <p className="text-muted-foreground">Noch keine Beiträge.</p>}
        {posts.data?.posts.map((p) => (
          <Link key={p.id} to={`/p/${id}/beitrag/${p.id}`} className="flex items-center gap-3 rounded-lg px-2 min-h-[44px] hover:bg-muted">
            <ChannelTag platform={p.target_channel} color={p.channel_id ? colors[p.channel_id] : undefined} name={chName(p.channel_id)} />
            <span className="flex-1 truncate">{p.title || p.body.slice(0, 80) || 'Ohne Titel'}</span>
            <span className="text-xs text-muted-foreground shrink-0">{fmtDateTime(p.scheduled_at)}</span>
            <StatusChip status={p.status} />
          </Link>
        ))}
      </section>
    </div>
  );
}
