import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Save, Trash2 } from 'lucide-react';
import { api } from '../api.ts';
import { errorText, fromLocalInput, toLocalInput, useChannels, useLoad, useProject } from '../data.ts';
import { ErrorText, StatusChip } from '../components/bits.tsx';
import { PostWorkbench } from '../components/PostWorkbench.tsx';
import { PromptPanel } from '../components/PromptPanel.tsx';
import type { Publication } from '../../shared/media.ts';
import { btnPrimary, btnSecondary, card, input } from '../ui.ts';
import {
  PLATFORMS,
  PLATFORM_LABELS,
  POST_STATUSES,
  POST_STATUS_LABELS,
  boardColumns,
  type Campaign,
  type Platform,
  type Post,
  type PostStatus,
} from '../../shared/planning.ts';

// Beitrags-Arbeitsplatz: Angaben, Medien, Posten von Hand, „Schon gepostet“.
export function PostPage() {
  const { id, postId } = useParams();
  const navigate = useNavigate();
  const { project } = useProject(id);
  const loaded = useLoad<{ post: Post }>(`/projects/${id}/posts/${postId}`);
  const campaigns = useLoad<{ campaigns: Campaign[] }>(`/projects/${id}/campaigns`);
  const { channels, colors } = useChannels(id);
  const pubs = useLoad<{ publications: Publication[] }>(`/projects/${id}/posts/${postId}/publications`);
  const publications = pubs.data?.publications ?? [];
  const [form, setForm] = useState<Post | null>(null);
  // Neu laden der Medien am Beitrag, wenn ein Prompt-Ergebnis eingetragen wurde.
  const [workbenchKey, setWorkbenchKey] = useState(0);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => { if (loaded.data) setForm(loaded.data.post); }, [loaded.data]);
  if (loaded.error) return <ErrorText text={loaded.error} />;
  if (!form) return <p className="text-muted-foreground">Lädt …</p>;

  const set = (patch: Partial<Post>) => { setForm({ ...form, ...patch }); setMsg(''); };
  // Ohne Freigabekette die beiden Stufen nur anbieten, wenn der Beitrag schon darin steht.
  const visible = boardColumns(project?.approval_required ?? true);
  const statusOptions = POST_STATUSES.filter((s) => visible.includes(s) || s === form.status);

  const save = async () => {
    setErr('');
    try {
      const r = await api<{ post: Post }>(`/projects/${id}/posts/${postId}`, {
        method: 'PATCH',
        body: {
          title: form.title, body: form.body, hashtags: form.hashtags, status: form.status,
          campaign_id: form.campaign_id, channel_id: form.channel_id,
          target_channel: form.channel_id ? undefined : form.target_channel,
          scheduled_at: form.scheduled_at,
        },
      });
      setForm(r.post);
      setMsg('Gespeichert.');
    } catch (e) {
      setErr(errorText(e, 'Speichern fehlgeschlagen.'));
    }
  };

  // Grund vor dem Klick nennen, nicht danach (Spec 4.3).
  const deleteBlocked = publications.length > 0
    ? 'Der Beitrag steht im Posting-Log – zuerst die Einträge unter „Schon gepostet“ entfernen.'
    : form.status === 'published' ? 'Veröffentlichte Beiträge lassen sich nicht löschen – Status zuerst zurücksetzen.' : '';
  const remove = async () => {
    if (!window.confirm('Beitrag löschen?')) return;
    try {
      await api(`/projects/${id}/posts/${postId}`, { method: 'DELETE' });
      navigate(`/p/${id}?view=board`);
    } catch (e) {
      setErr(errorText(e, 'Löschen fehlgeschlagen.'));
    }
  };

  return (
    <div className="flex flex-col gap-6 max-w-3xl">
      <Link to={`/p/${id}?view=board`} className="text-sm text-primary">← Board</Link>
      <section className={`${card} flex flex-col gap-3`} aria-label="Beitrag">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-xl font-semibold">Beitrag</h1>
          <StatusChip status={form.status} />
        </div>
        <label className="flex flex-col gap-1 text-sm">Titel / Aufhänger
          <input className={input} value={form.title} maxLength={300} onChange={(e) => set({ title: e.target.value })} />
        </label>
        <label className="flex flex-col gap-1 text-sm">Text
          <textarea className={`${input} py-2`} rows={8} value={form.body} onChange={(e) => set({ body: e.target.value })} />
        </label>
        <label className="flex flex-col gap-1 text-sm">Hashtags
          <input className={input} value={form.hashtags} maxLength={2000} onChange={(e) => set({ hashtags: e.target.value })} />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-sm">Kanal (geplant)
            <select className={input} value={form.channel_id ?? ''} onChange={(e) => {
              const ch = channels.find((c) => c.id === e.target.value);
              set({ channel_id: ch?.id ?? null, target_channel: ch ? ch.platform : form.target_channel });
            }}>
              <option value="">– noch kein Konto –</option>
              {channels.map((c) => <option key={c.id} value={c.id}>{PLATFORM_LABELS[c.platform]}: {c.name}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm">Plattform (Absicht)
            <select className={input} value={form.target_channel ?? ''} disabled={!!form.channel_id}
              onChange={(e) => set({ target_channel: (e.target.value || null) as Platform | null })}>
              <option value="">– offen –</option>
              {PLATFORMS.map((p) => <option key={p} value={p}>{PLATFORM_LABELS[p]}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm">Termin
            <input className={input} type="datetime-local" value={toLocalInput(form.scheduled_at)} onChange={(e) => set({ scheduled_at: fromLocalInput(e.target.value) })} />
          </label>
          <label className="flex flex-col gap-1 text-sm">Status
            <select className={input} value={form.status} onChange={(e) => set({ status: e.target.value as PostStatus })}>
              {statusOptions.map((s) => <option key={s} value={s}>{POST_STATUS_LABELS[s]}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm sm:col-span-2">Kampagne
            <select className={input} value={form.campaign_id ?? ''} onChange={(e) => set({ campaign_id: e.target.value || null })}>
              <option value="">– keine –</option>
              {campaigns.data?.campaigns.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
            </select>
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className={btnPrimary} onClick={() => void save()}><Save className="h-4 w-4" aria-hidden /> Speichern</button>
          <button type="button" className={btnSecondary} onClick={() => void remove()} disabled={!!deleteBlocked} title={deleteBlocked || undefined}>
            <Trash2 className="h-4 w-4" aria-hidden /> Löschen
          </button>
          {msg && <span className="text-sm text-success">{msg}</span>}
          <ErrorText text={err} />
        </div>
        {deleteBlocked && <p className="text-xs text-muted-foreground">{deleteBlocked}</p>}
      </section>
      <PostWorkbench key={workbenchKey} projectId={id!} post={form} channels={channels} colors={colors} publications={publications}
        reloadPublications={pubs.reload} onPostChanged={(p) => setForm({ ...form, status: p.status, updated_at: p.updated_at })} />
      <PromptPanel projectId={id!} postId={postId!} onResult={() => setWorkbenchKey((k) => k + 1)} />
    </div>
  );
}
