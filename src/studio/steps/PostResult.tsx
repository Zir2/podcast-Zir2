import { useState } from 'react';
import { updateSocialPost, type StudioSocialPost } from '../social';
import { AutoSave } from '../AutoSave';

/** Abrufe und Link eines veröffentlichten Beitrags, von Hand eingetragen und automatisch gespeichert. */
export default function PostResult({ post, onSaved }: {
  post: StudioSocialPost;
  onSaved: (p: StudioSocialPost) => void;
  onError?: (msg: string | null) => void;
}) {
  const [views, setViews] = useState(post.views !== null ? String(post.views) : '');
  const [url, setUrl] = useState(post.published_url ?? '');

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
      <AutoSave
        value={{ views: views.trim(), url: url.trim() }}
        saved={{ views: post.views !== null ? String(post.views) : '', url: (post.published_url ?? '').trim() }}
        save={async v => {
          const n = v.views === '' ? null : Number(v.views);
          if (n !== null && (!Number.isInteger(n) || n < 0)) throw new Error('Abrufe bitte als ganze Zahl ab 0 eintragen.');
          onSaved(await updateSocialPost(post.id, { views: n, published_url: v.url }));
        }} />
    </div>
  );
}
