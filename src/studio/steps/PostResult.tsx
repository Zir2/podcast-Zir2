import { useState } from 'react';
import { Save } from 'lucide-react';
import { updateSocialPost, type StudioSocialPost } from '../social';

/** Abrufe und Link eines veröffentlichten Beitrags, von Hand eingetragen. */
export default function PostResult({ post, onSaved, onError }: {
  post: StudioSocialPost;
  onSaved: (p: StudioSocialPost) => void;
  onError: (msg: string | null) => void;
}) {
  const [views, setViews] = useState(post.views !== null ? String(post.views) : '');
  const [url, setUrl] = useState(post.published_url ?? '');
  const [busy, setBusy] = useState(false);
  const dirty = views !== (post.views !== null ? String(post.views) : '') || url !== (post.published_url ?? '');

  const save = async () => {
    setBusy(true); onError(null);
    try {
      const v = views.trim() === '' ? null : Number(views.trim());
      if (v !== null && (!Number.isInteger(v) || v < 0)) throw new Error('Abrufe bitte als ganze Zahl ab 0 eintragen.');
      onSaved(await updateSocialPost(post.id, { views: v, published_url: url }));
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Speichern fehlgeschlagen');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg bg-emerald-500/5 border border-emerald-500/20 px-3 py-2" data-testid="post-result">
      <label className="text-xs text-slate-300">Abrufe
        <input inputMode="numeric" value={views} onChange={e => setViews(e.target.value)} placeholder="z. B. 350"
          className="ml-2 w-24 rounded bg-slate-800 border border-white/10 px-2 py-1 text-sm text-white" />
      </label>
      <label className="flex-1 min-w-[12rem] text-xs text-slate-300">Link zum Beitrag
        <input value={url} onChange={e => setUrl(e.target.value)} placeholder="https://…"
          className="ml-2 w-full max-w-sm rounded bg-slate-800 border border-white/10 px-2 py-1 text-sm text-white" />
      </label>
      <button onClick={save} disabled={busy || !dirty}
        className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2.5 py-1 text-xs text-slate-200 hover:bg-white/5 disabled:opacity-50">
        <Save className="h-3.5 w-3.5" /> Speichern
      </button>
    </div>
  );
}
