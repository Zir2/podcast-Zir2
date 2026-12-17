import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Film, Undo2 } from 'lucide-react';
import { api } from '../api.ts';
import { errorText, fmtDateTime, useChannels, useLoad } from '../data.ts';
import { ChannelTag, CopyButton, ErrorText, ExternalButton } from '../components/bits.tsx';
import { GuideBox } from '../components/GuideBox.tsx';
import { btnPrimary, btnSecondary, card } from '../ui.ts';
import { postText, type Publication, type TodoPost } from '../../shared/media.ts';
import { PLATFORM_LABELS, PLATFORM_UPLOAD_URLS, type Campaign, type Channel, type Post } from '../../shared/planning.ts';

type Done = { post: TodoPost; pubId: string; prevStatus: Post['status'] };

// „Zu posten“: die Arbeitsliste fuers Posten von Hand. Je Beitrag alles in einer
// Zeile - Text kopieren, Video oeffnen, Plattform oeffnen, „Gepostet“ - ohne den
// Beitrag erst suchen und oeffnen zu muessen. „Gepostet“ traegt jetzt auf dem
// geplanten Kanal ein; Link nachtragen geht spaeter am Beitrag.
export function TodoPage() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  // ?kampagne=<id> aus Stella, ?ref=<external_ref> aus dem Studio (eine Folge)
  const campaignId = params.get('kampagne');
  const campaignRef = params.get('ref');
  const filter = campaignId ? `?campaign_id=${campaignId}` : campaignRef ? `?campaign_ref=${encodeURIComponent(campaignRef)}` : '';
  const list = useLoad<{ posts: TodoPost[] }>(`/projects/${id}/todo${filter}`);
  const campaigns = useLoad<{ campaigns: Campaign[] }>(`/projects/${id}/campaigns`);
  const { channels, colors } = useChannels(id);
  const [done, setDone] = useState<Done | null>(null);
  const [err, setErr] = useState('');

  const campaign = campaigns.data?.campaigns.find((c) => (campaignId ? c.id === campaignId : c.external_ref === campaignRef));
  const posts = (list.data?.posts ?? []).filter((p) => p.id !== done?.post.id);
  const now = Date.now();

  const channelFor = (p: TodoPost): Channel | undefined =>
    channels.find((c) => c.id === p.channel_id) ?? channels.find((c) => c.platform === p.target_channel);

  const markPosted = async (p: TodoPost) => {
    const ch = channelFor(p);
    if (!ch) return;
    setErr('');
    try {
      const r = await api<{ publication: Publication }>(`/projects/${id}/posts/${p.id}/publications`, {
        method: 'POST',
        body: { channel_id: ch.id, published_at: new Date().toISOString(), set_published: true },
      });
      setDone({ post: p, pubId: r.publication.id, prevStatus: p.status });
      list.reload();
    } catch (e) {
      setErr(errorText(e, 'Eintragen fehlgeschlagen.'));
    }
  };

  const undo = async () => {
    if (!done) return;
    setErr('');
    try {
      await api(`/projects/${id}/posts/${done.post.id}/publications/${done.pubId}`, { method: 'DELETE' });
      await api(`/projects/${id}/posts/${done.post.id}`, { method: 'PATCH', body: { status: done.prevStatus } });
      setDone(null);
      list.reload();
    } catch (e) {
      setErr(errorText(e, 'Rückgängig machen fehlgeschlagen.'));
    }
  };

  return (
    <div className="flex flex-col gap-4 max-w-3xl">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">Zu posten</h1>
        <p className="text-sm text-muted-foreground">
          Je Beitrag: Text kopieren, Video öffnen und herunterladen, auf der Plattform posten, dann „Gepostet“.
        </p>
        {(campaignId || campaignRef) && (
          <p className="text-sm">
            Nur Kampagne <strong>{campaign?.name ?? '…'}</strong> ·{' '}
            <button type="button" className="underline min-h-0" onClick={() => setParams({})}>alle zeigen</button>
          </p>
        )}
      </div>

      <GuideBox />

      {done && (
        <div role="status" className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card px-4 py-2 text-sm">
          <CheckCircle2 className="h-4 w-4 text-success" aria-hidden />
          <span className="flex-1">„{titleOf(done.post)}“ als gepostet eingetragen.</span>
          <Link to={`/p/${id}/beitrag/${done.post.id}`} className="underline">Link nachtragen</Link>
          <button type="button" className={btnSecondary} onClick={() => void undo()}><Undo2 className="h-4 w-4" aria-hidden /> Rückgängig</button>
        </div>
      )}
      <ErrorText text={err || list.error} />

      {list.data && posts.length === 0 && (
        <p className={`${card} text-muted-foreground`}>Nichts mehr offen. 🎉</p>
      )}

      {posts.map((p) => {
        const ch = channelFor(p);
        const platform = ch?.platform ?? p.target_channel;
        const late = p.scheduled_at && Date.parse(p.scheduled_at) < now;
        const text = postText(p);
        return (
          <article key={p.id} className={`${card} flex flex-col gap-3`} data-testid="todo-post">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <Link to={`/p/${id}/beitrag/${p.id}`} className="font-semibold hover:underline min-w-0 break-words">{titleOf(p)}</Link>
              <span className="flex items-center gap-2 text-sm">
                <ChannelTag platform={platform} color={ch ? colors[ch.id] : undefined} name={ch?.name} />
                <span className={late ? 'text-warning' : 'text-muted-foreground'}>
                  {p.scheduled_at ? `${late ? 'fällig seit ' : ''}${fmtDateTime(p.scheduled_at)}` : 'ohne Termin'}
                </span>
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
              <CopyButton text={text} label="Text kopieren" />
              {p.assets[0]
                ? <ExternalButton href={p.assets[0].url} label={p.assets.length > 1 ? `Video 1 von ${p.assets.length}` : 'Video öffnen'} />
                : <span className={`${btnSecondary} opacity-60 cursor-default`}><Film className="h-4 w-4" aria-hidden /> kein Video</span>}
              {platform && <ExternalButton href={PLATFORM_UPLOAD_URLS[platform]} label={`${PLATFORM_LABELS[platform]} öffnen`} />}
              {ch
                ? <button type="button" className={btnPrimary} onClick={() => void markPosted(p)}><CheckCircle2 className="h-4 w-4" aria-hidden /> Gepostet</button>
                : <Link to={`/p/${id}/kanaele`} className={btnSecondary}>{platform ? `${PLATFORM_LABELS[platform]}-Kanal anlegen` : 'Kanal wählen'}</Link>}
            </div>
          </article>
        );
      })}
    </div>
  );
}

function titleOf(p: Pick<Post, 'title' | 'body'>): string {
  return p.title.trim() || p.body.trim().split('\n')[0].slice(0, 80) || 'Beitrag ohne Text';
}
