import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Save, Trash2 } from 'lucide-react';
import { api } from '../api.ts';
import { errorText, useLoad } from '../data.ts';
import { CopyButton, ErrorText, ExternalButton } from '../components/bits.tsx';
import { AssetFields } from '../components/AssetForm.tsx';
import { draftBody, draftOf, type AssetDraft } from '../assetDraft.ts';
import { btnPrimary, btnSecondary, card, input } from '../ui.ts';
import { captionText, type Asset } from '../../shared/media.ts';
import type { Campaign } from '../../shared/planning.ts';

// Ein Medium: Angaben (konzeptweit bzw. je Variante) und seine Caption.
export function AssetPage() {
  const { id, assetId } = useParams();
  const navigate = useNavigate();
  const loaded = useLoad<{ asset: Asset }>(`/projects/${id}/assets/${assetId}`);
  const campaigns = useLoad<{ campaigns: Campaign[] }>(`/projects/${id}/campaigns`);
  const asset = loaded.data?.asset ?? null;
  const siblings = useLoad<{ assets: Asset[] }>(asset?.creative ? `/projects/${id}/assets?creative=${encodeURIComponent(asset.creative)}${asset.campaign_id ? `&campaign_id=${asset.campaign_id}` : ''}` : null);
  const [draft, setDraft] = useState<AssetDraft | null>(null);
  const [cap, setCap] = useState({ text: '', hashtags: '' });
  const [msg, setMsg] = useState('');
  const [capMsg, setCapMsg] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!loaded.data) return;
    setDraft(draftOf(loaded.data.asset));
    setCap({ text: loaded.data.asset.caption_text ?? '', hashtags: loaded.data.asset.caption_hashtags ?? '' });
  }, [loaded.data]);

  if (loaded.error) return <ErrorText text={loaded.error} />;
  if (!asset || !draft) return <p className="text-muted-foreground">Lädt …</p>;

  const variantCount = siblings.data?.assets.length ?? 1;

  const save = async () => {
    setErr(''); setMsg('');
    try {
      const r = await api<{ asset: Asset }>(`/projects/${id}/assets/${assetId}`, { method: 'PATCH', body: draftBody(draft) });
      loaded.setData(r);
      siblings.reload();
      setMsg('Gespeichert.');
    } catch (e) {
      setErr(errorText(e, 'Speichern fehlgeschlagen.'));
    }
  };

  const saveCaption = async () => {
    setErr(''); setCapMsg('');
    try {
      const r = await api<{ asset: Asset }>(`/projects/${id}/assets/${assetId}/caption`, { method: 'PUT', body: cap });
      loaded.setData(r);
      setCapMsg('Caption gespeichert.');
    } catch (e) {
      setErr(errorText(e, 'Speichern fehlgeschlagen.'));
    }
  };

  const remove = async () => {
    const attached = asset.post_count ? ` Es hängt an ${asset.post_count} Beitrag${asset.post_count === 1 ? '' : 'en'} und wird dort entfernt.` : '';
    if (!window.confirm(`Medium aus der Mediathek löschen?${attached} Die Datei selbst (z. B. in Google Drive) bleibt unberührt.`)) return;
    try {
      await api(`/projects/${id}/assets/${assetId}`, { method: 'DELETE' });
      navigate(`/p/${id}/assets`);
    } catch (e) {
      setErr(errorText(e, 'Löschen fehlgeschlagen.'));
    }
  };

  return (
    <div className="flex flex-col gap-6 max-w-3xl">
      <Link to={`/p/${id}/assets`} className="text-sm text-primary">← Assets</Link>
      <section className={`${card} flex flex-col gap-3`} aria-label="Medium">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-xl font-semibold">{asset.title || asset.creative || 'Medium'}</h1>
          <ExternalButton href={asset.url} label="Medium öffnen" />
        </div>
        {asset.creative && (
          <p className="text-sm text-muted-foreground">
            Variante von <span className="font-mono">{asset.creative}</span>. Titel, Tags und Kampagne gelten für alle {variantCount} Variante{variantCount === 1 ? '' : 'n'} dieses Konzepts.
          </p>
        )}
        <AssetFields draft={draft} set={(patch) => { setDraft({ ...draft, ...patch }); setMsg(''); }} campaigns={campaigns.data?.campaigns ?? []} />
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className={btnPrimary} onClick={() => void save()}><Save className="h-4 w-4" aria-hidden /> Speichern</button>
          <button type="button" className={btnSecondary} onClick={() => void remove()}><Trash2 className="h-4 w-4" aria-hidden /> Löschen</button>
          {msg && <span className="text-sm text-success">{msg}</span>}
          <ErrorText text={err} />
        </div>
      </section>

      <section className={`${card} flex flex-col gap-3`} aria-label="Caption">
        <h2 className="text-lg font-semibold">Caption</h2>
        <p className="text-sm text-muted-foreground">Gehört nur zu diesem Medium (jede Sprache hat ihre eigene). Beim Anhängen an einen Beitrag wird sie als Startwert kopiert.</p>
        <label className="flex flex-col gap-1 text-sm">Text
          <textarea className={`${input} py-2`} rows={5} value={cap.text} onChange={(e) => { setCap({ ...cap, text: e.target.value }); setCapMsg(''); }} />
        </label>
        <label className="flex flex-col gap-1 text-sm">Hashtags
          <input className={input} value={cap.hashtags} maxLength={2000} onChange={(e) => { setCap({ ...cap, hashtags: e.target.value }); setCapMsg(''); }} />
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className={btnPrimary} onClick={() => void saveCaption()}><Save className="h-4 w-4" aria-hidden /> Caption speichern</button>
          <CopyButton text={captionText(cap.text, cap.hashtags)} label="Caption kopieren" />
          {capMsg && <span className="text-sm text-success">{capMsg}</span>}
        </div>
      </section>
    </div>
  );
}
