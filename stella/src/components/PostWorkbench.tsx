import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Paperclip, Save, Trash2 } from 'lucide-react';
import { api } from '../api.ts';
import { errorText, fmtDateTime, fromLocalInput, toLocalInput, useLoad } from '../data.ts';
import { ChannelTag, CopyButton, ErrorText, ExternalButton } from './bits.tsx';
import { btnPrimary, btnSecondary, card, input } from '../ui.ts';
import { fmtLength, postText, type Asset, type PostAsset, type Publication } from '../../shared/media.ts';
import { PLATFORM_LABELS, PLATFORM_UPLOAD_URLS, type Channel, type Post } from '../../shared/planning.ts';

interface Props {
  projectId: string;
  post: Post;
  channels: Channel[];
  colors: Record<string, string>;
  publications: Publication[];
  reloadPublications: () => void;
  onPostChanged: (post: Post) => void;
}

function assetLabel(a: Asset): string {
  const variant = a.creative ? `${a.creative} · ${a.locale} · ${fmtLength(a.length_s)}` : '';
  return [a.title, variant].filter(Boolean).join(' – ') || a.url;
}

// Medien am Beitrag, Posten von Hand (Spec F.20) und das Posting-Log.
export function PostWorkbench({ projectId, post, channels, colors, publications, reloadPublications, onPostChanged }: Props) {
  const base = `/projects/${projectId}/posts/${post.id}`;
  const attached = useLoad<{ items: PostAsset[] }>(`${base}/assets`);
  const library = useLoad<{ assets: Asset[] }>(`/projects/${projectId}/assets`);
  const [items, setItems] = useState<PostAsset[]>([]);
  const [pick, setPick] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => { if (attached.data) setItems(attached.data.items); }, [attached.data]);

  const attachedIds = new Set(items.map((i) => i.asset_id));
  // Medien der eigenen Kampagne zuerst anbieten.
  const choices = (library.data?.assets ?? [])
    .filter((a) => !attachedIds.has(a.id))
    .sort((a, b) => Number(b.campaign_id === post.campaign_id && !!post.campaign_id) - Number(a.campaign_id === post.campaign_id && !!post.campaign_id));

  const attach = async () => {
    if (!pick) return;
    setErr('');
    try {
      const r = await api<{ items: PostAsset[] }>(`${base}/assets`, { method: 'POST', body: { asset_id: pick } });
      setItems(r.items);
      setPick('');
      library.reload();
    } catch (e) {
      setErr(errorText(e, 'Anhängen fehlgeschlagen.'));
    }
  };

  const detach = async (assetId: string) => {
    setErr('');
    try {
      const r = await api<{ items: PostAsset[] }>(`${base}/assets/${assetId}`, { method: 'DELETE' });
      setItems(r.items);
    } catch (e) {
      setErr(errorText(e, 'Entfernen fehlgeschlagen.'));
    }
  };

  const saveCaption = async (assetId: string, caption: string) => {
    setErr('');
    try {
      const r = await api<{ items: PostAsset[] }>(`${base}/assets/${assetId}`, { method: 'PATCH', body: { caption } });
      setItems(r.items);
    } catch (e) {
      setErr(errorText(e, 'Speichern fehlgeschlagen.'));
    }
  };

  const plannedChannel = channels.find((c) => c.id === post.channel_id);
  const platform = plannedChannel?.platform ?? post.target_channel;
  const text = postText(post);

  return (
    <>
      <section className={`${card} flex flex-col gap-3`} aria-label="Medien">
        <h2 className="text-lg font-semibold">Medien</h2>
        {items.length === 0 && <p className="text-sm text-muted-foreground">Noch kein Medium angehängt.</p>}
        {items.map((i) => (
          <AttachedAsset key={i.asset_id} projectId={projectId} item={i} onSave={saveCaption} onDetach={detach} />
        ))}
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-1 min-w-[220px] flex-col gap-1 text-sm">Aus der Mediathek anhängen
            <select className={input} value={pick} onChange={(e) => setPick(e.target.value)}>
              <option value="">– Medium wählen –</option>
              {choices.map((a) => <option key={a.id} value={a.id}>{assetLabel(a)}</option>)}
            </select>
          </label>
          <button type="button" className={btnSecondary} onClick={() => void attach()} disabled={!pick}><Paperclip className="h-4 w-4" aria-hidden /> Anhängen</button>
          <Link to={`/p/${projectId}/assets`} className="text-sm text-primary min-h-[44px] inline-flex items-center">Neues Medium in der Mediathek anlegen</Link>
        </div>
        <ErrorText text={err} />
      </section>

      <section className={`${card} flex flex-col gap-4`} aria-label="Posten von Hand">
        <div>
          <h2 className="text-lg font-semibold">Posten von Hand</h2>
          <p className="text-sm text-muted-foreground">Stella veröffentlicht nicht selbst. So geht’s: Text kopieren, Medium öffnen und herunterladen, auf der Plattform hochladen, dann hier als gepostet eintragen.</p>
        </div>
        <ol className="flex flex-col gap-3 text-sm">
          <li className="flex flex-wrap items-center gap-3">
            <span className="w-6 font-semibold">1.</span>
            <CopyButton text={text} label="Text kopieren" />
            {!text && <span className="text-muted-foreground">Der Beitrag hat noch keinen Text.</span>}
          </li>
          <li className="flex flex-wrap items-center gap-3">
            <span className="w-6 font-semibold">2.</span>
            {items.length === 0 && <span className="text-muted-foreground">Kein Medium angehängt.</span>}
            {items.map((i) => <ExternalButton key={i.asset_id} href={i.asset.url} label={`Öffnen: ${i.asset.title || i.asset.creative || 'Medium'}`} />)}
          </li>
          <li className="flex flex-wrap items-center gap-3">
            <span className="w-6 font-semibold">3.</span>
            {platform ? <ExternalButton href={PLATFORM_UPLOAD_URLS[platform]} label={`${PLATFORM_LABELS[platform]} öffnen`} /> : <span className="text-muted-foreground">Erst Kanal oder Plattform wählen.</span>}
            {plannedChannel?.url && <ExternalButton href={plannedChannel.url} label="Kanal öffnen" />}
          </li>
          <li className="flex gap-3">
            <span className="w-6 font-semibold pt-3">4.</span>
            <PostedForm base={base} post={post} channels={channels} publications={publications}
              onDone={(p) => { reloadPublications(); onPostChanged(p); }} />
          </li>
        </ol>
      </section>

      <PostingLog base={base} channels={channels} colors={colors} publications={publications} reload={reloadPublications} />
    </>
  );
}

function AttachedAsset({ projectId, item, onSave, onDetach }: {
  projectId: string;
  item: PostAsset;
  onSave: (assetId: string, caption: string) => Promise<void>;
  onDetach: (assetId: string) => Promise<void>;
}) {
  const [caption, setCaption] = useState(item.caption);
  useEffect(() => setCaption(item.caption), [item.caption]);
  const dirty = caption !== item.caption;
  return (
    <article className="rounded-xl bg-page p-3 flex flex-col gap-2" data-testid="post-asset">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link to={`/p/${projectId}/assets/${item.asset_id}`} className="font-medium hover:text-primary">{assetLabel(item.asset)}</Link>
        <div className="flex flex-wrap gap-2">
          <ExternalButton href={item.asset.url} label="Öffnen" />
          <button type="button" className={btnSecondary} onClick={() => void onDetach(item.asset_id)} aria-label="Medium vom Beitrag lösen"><Trash2 className="h-4 w-4" aria-hidden /></button>
        </div>
      </div>
      <label className="flex flex-col gap-1 text-sm">Caption für diesen Beitrag (Kopie, ändert die Mediathek nicht)
        <textarea className={`${input} py-2`} rows={3} value={caption} onChange={(e) => setCaption(e.target.value)} />
      </label>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={btnSecondary} disabled={!dirty} onClick={() => void onSave(item.asset_id, caption)}><Save className="h-4 w-4" aria-hidden /> Caption speichern</button>
        <CopyButton text={caption} label="Caption kopieren" />
      </div>
    </article>
  );
}

function PostedForm({ base, post, channels, publications, onDone }: {
  base: string;
  post: Post;
  channels: Channel[];
  publications: Publication[];
  onDone: (post: Post) => void;
}) {
  const done = new Set(publications.map((p) => p.channel_id));
  const open = channels.filter((c) => !done.has(c.id));
  const initial = open.find((c) => c.id === post.channel_id)?.id ?? open[0]?.id ?? '';
  const [channelId, setChannelId] = useState(initial);
  const [when, setWhen] = useState('');
  const [url, setUrl] = useState('');
  const [setPublished, setSetPublished] = useState(true);
  const [err, setErr] = useState('');

  // Nach dem Eintragen steht der Kanal nicht mehr zur Wahl: auf den naechsten springen.
  useEffect(() => { if (!open.some((c) => c.id === channelId)) setChannelId(initial); }, [open, channelId, initial]);

  if (channels.length === 0) return <p className="text-muted-foreground pt-3">Lege zuerst unter „Kanäle“ ein Konto an.</p>;
  if (open.length === 0) return <p className="text-muted-foreground pt-3">Auf allen Kanälen schon eingetragen.</p>;

  const submit = async () => {
    setErr('');
    try {
      const r = await api<{ publication: Publication; post: Post }>(`${base}/publications`, {
        method: 'POST',
        body: { channel_id: channelId, published_at: fromLocalInput(when), url: url.trim(), set_published: setPublished },
      });
      setWhen(''); setUrl('');
      onDone(r.post);
    } catch (e) {
      setErr(errorText(e, 'Eintragen fehlgeschlagen.'));
    }
  };

  return (
    <div className="flex flex-1 flex-col gap-2">
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="flex flex-col gap-1">Gepostet auf
          <select className={input} value={channelId} onChange={(e) => setChannelId(e.target.value)}>
            {open.map((c) => <option key={c.id} value={c.id}>{PLATFORM_LABELS[c.platform]}: {c.name}</option>)}
          </select>
        </label>
        <div className="flex flex-col gap-1">
          <label htmlFor="posted-when">Zeitpunkt</label>
          <div className="flex gap-2">
            <input id="posted-when" className={input} type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
            <button type="button" className={btnSecondary} onClick={() => setWhen(toLocalInput(new Date().toISOString()))}>Jetzt</button>
          </div>
        </div>
        <label className="flex flex-col gap-1 sm:col-span-2">Link zum Beitrag auf der Plattform (kann später nachgetragen werden)
          <input className={input} type="url" value={url} placeholder="https://…" onChange={(e) => setUrl(e.target.value)} />
        </label>
      </div>
      <label className="flex items-center gap-2 min-h-[44px]">
        <input type="checkbox" className="h-5 w-5" checked={setPublished} onChange={(e) => setSetPublished(e.target.checked)} />
        Status auf „Veröffentlicht“ setzen
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={btnPrimary} onClick={() => void submit()} disabled={!when || !channelId}>
          <CheckCircle2 className="h-4 w-4" aria-hidden /> Als gepostet eintragen
        </button>
        {!when && <span className="text-xs text-muted-foreground">Zeitpunkt wählen oder „Jetzt“.</span>}
        <ErrorText text={err} />
      </div>
    </div>
  );
}

function PostingLog({ base, channels, colors, publications, reload }: {
  base: string;
  channels: Channel[];
  colors: Record<string, string>;
  publications: Publication[];
  reload: () => void;
}) {
  const [err, setErr] = useState('');
  const remove = async (pub: Publication) => {
    if (!window.confirm('Eintrag aus dem Posting-Log entfernen? Auf der Plattform selbst ändert sich nichts.')) return;
    setErr('');
    try {
      await api(`${base}/publications/${pub.id}`, { method: 'DELETE' });
      reload();
    } catch (e) {
      setErr(errorText(e, 'Entfernen fehlgeschlagen.'));
    }
  };
  return (
    <section className={`${card} flex flex-col gap-3`} aria-label="Schon gepostet">
      <h2 className="text-lg font-semibold">Schon gepostet</h2>
      {publications.length === 0 && <p className="text-sm text-muted-foreground">Noch nirgends eingetragen.</p>}
      {publications.map((pub) => {
        const ch = channels.find((c) => c.id === pub.channel_id);
        return (
          <LogEntry key={pub.id} base={base} pub={pub} label={ch ? `${PLATFORM_LABELS[ch.platform]}: ${ch.name}` : 'Kanal'}
            tag={<ChannelTag platform={ch?.platform ?? null} color={colors[pub.channel_id]} name={ch?.name} />}
            onRemove={() => void remove(pub)} onSaved={reload} />
        );
      })}
      <ErrorText text={err} />
    </section>
  );
}

function LogEntry({ base, pub, label, tag, onRemove, onSaved }: {
  base: string;
  pub: Publication;
  label: string;
  tag: ReactNode;
  onRemove: () => void;
  onSaved: () => void;
}) {
  const [url, setUrl] = useState(pub.url);
  const [err, setErr] = useState('');
  useEffect(() => setUrl(pub.url), [pub.url]);
  const save = async () => {
    setErr('');
    try {
      await api(`${base}/publications/${pub.id}`, { method: 'PATCH', body: { url: url.trim() } });
      onSaved();
    } catch (e) {
      setErr(errorText(e, 'Speichern fehlgeschlagen.'));
    }
  };
  return (
    <article className="rounded-xl bg-page p-3 flex flex-col gap-2" data-testid="publication">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-2">{tag} <span className="font-medium">{label}</span> <span className="text-sm text-muted-foreground">{fmtDateTime(pub.published_at)}</span></span>
        <div className="flex flex-wrap gap-2">
          {pub.url && <ExternalButton href={pub.url} label="Ansehen" />}
          <button type="button" className={btnSecondary} onClick={onRemove} aria-label={`Eintrag ${label} entfernen`}><Trash2 className="h-4 w-4" aria-hidden /></button>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <input className={`${input} flex-1 min-w-[200px]`} type="url" aria-label={`Link für ${label}`} placeholder="Link nachtragen: https://…" value={url} onChange={(e) => setUrl(e.target.value)} />
        <button type="button" className={btnSecondary} disabled={url === pub.url} onClick={() => void save()}><Save className="h-4 w-4" aria-hidden /> Link speichern</button>
      </div>
      <ErrorText text={err} />
    </article>
  );
}
