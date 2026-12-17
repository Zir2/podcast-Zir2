import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Film, Plus, X } from 'lucide-react';
import { api } from '../api.ts';
import { errorText, useLoad } from '../data.ts';
import { ErrorText } from '../components/bits.tsx';
import { AssetFields } from '../components/AssetForm.tsx';
import { EMPTY_DRAFT, draftBody, type AssetDraft } from '../assetDraft.ts';
import { btnPrimary, btnSecondary, card, input } from '../ui.ts';
import { ASSET_SOURCE_LABELS, cellKey, fmtLength, variantMatrices, type Asset } from '../../shared/media.ts';
import type { Campaign } from '../../shared/planning.ts';

// Mediathek: alle Medien als Links, oben die Varianten-Matrix je Konzept.
// Suche und Kampagnenfilter stecken in der URL (?q=, ?k=).
export function AssetsPage() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const search = params.get('q') ?? '';
  const campaignFilter = params.get('k') ?? '';
  const query = new URLSearchParams();
  if (search) query.set('q', search);
  if (campaignFilter) query.set('campaign_id', campaignFilter);
  const assets = useLoad<{ assets: Asset[] }>(`/projects/${id}/assets?${query}`);
  const campaigns = useLoad<{ campaigns: Campaign[] }>(`/projects/${id}/campaigns`);
  const campaignList = campaigns.data?.campaigns ?? [];
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState<AssetDraft>(EMPTY_DRAFT);
  const [caption, setCaption] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value); else next.delete(key);
    setParams(next, { replace: true });
  };

  const add = async () => {
    setErr(''); setMsg('');
    try {
      // Titel und Tags gelten fuers ganze Konzept: leer gelassen heisst hier
      // „nicht angeben“ (erben), nicht „fuer alle Varianten leeren“.
      const { title, tags, ...rest } = draftBody(draft);
      const r = await api<{ asset: Asset; replaced: boolean }>(`/projects/${id}/assets`, {
        method: 'POST',
        body: { ...rest, ...(title.trim() ? { title } : {}), ...(tags.trim() ? { tags } : {}), ...(caption.trim() ? { caption } : {}) },
      });
      setMsg(r.replaced ? 'Variante ersetzt (neuer Link).' : 'Medium angelegt.');
      // Fuer die naechste Variante desselben Konzepts bleiben Kampagne, Konzept und Sprache stehen.
      setDraft({ ...EMPTY_DRAFT, title: draft.title, tags: draft.tags, campaign_id: draft.campaign_id, creative: draft.creative, locale: draft.locale, source: draft.source });
      setCaption('');
      assets.reload();
    } catch (e) {
      setErr(errorText(e, 'Anlegen fehlgeschlagen.'));
    }
  };

  const list = assets.data?.assets ?? [];
  const matrices = variantMatrices(list);
  const campaignName = (cid: string | null) => campaignList.find((k) => k.id === cid)?.name ?? 'ohne Kampagne';

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Assets</h1>
        <button type="button" className={adding ? btnSecondary : btnPrimary} onClick={() => { setAdding(!adding); setMsg(''); setErr(''); }}>
          {adding ? <X className="h-4 w-4" aria-hidden /> : <Plus className="h-4 w-4" aria-hidden />} {adding ? 'Schließen' : 'Medium hinzufügen'}
        </button>
      </div>

      {adding && (
        <section className={`${card} flex flex-col gap-3`} aria-label="Medium hinzufügen">
          <p className="text-sm text-muted-foreground">Stella speichert keine Dateien, nur den Link (z. B. Google Drive, Freigabe „Jeder mit dem Link“).</p>
          <AssetFields draft={draft} set={(patch) => setDraft({ ...draft, ...patch })} campaigns={campaignList} />
          <label className="flex flex-col gap-1 text-sm">Caption (optional, gehört zu diesem Medium)
            <textarea className={`${input} py-2`} rows={3} value={caption} onChange={(e) => setCaption(e.target.value)} />
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className={btnPrimary} onClick={() => void add()} disabled={!draft.url.trim()}>Speichern</button>
            {msg && <span className="text-sm text-success">{msg}</span>}
            <ErrorText text={err} />
          </div>
        </section>
      )}

      <div className="flex flex-wrap gap-2">
        <input className={`${input} max-w-xs`} type="search" aria-label="Medien durchsuchen" placeholder="Suchen (Titel, Tag, Caption …)"
          defaultValue={search} onKeyDown={(e) => { if (e.key === 'Enter') setParam('q', (e.target as HTMLInputElement).value.trim()); }}
          onBlur={(e) => setParam('q', e.target.value.trim())} />
        <select className={`${input} w-auto`} aria-label="Nach Kampagne filtern" value={campaignFilter} onChange={(e) => setParam('k', e.target.value)}>
          <option value="">Alle Kampagnen</option>
          <option value="none">Ohne Kampagne</option>
          {campaignList.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
        </select>
      </div>
      <ErrorText text={assets.error} />

      {matrices.length > 0 && (
        <section className={`${card} flex flex-col gap-4`} aria-label="Varianten">
          <h2 className="text-lg font-semibold">Varianten je Konzept</h2>
          {matrices.map((m) => (
            <div key={`${m.campaign_id}/${m.creative}`} className="flex flex-col gap-2" data-testid="variant-matrix">
              <h3 className="font-medium"><span className="font-mono">{m.creative}</span> <span className="text-sm text-muted-foreground">· {campaignName(m.campaign_id)}</span></h3>
              <div className="overflow-x-auto">
                <table className="text-sm border-separate border-spacing-1">
                  <thead>
                    <tr>
                      <th className="text-left font-normal text-muted-foreground px-2">Sprache</th>
                      {m.lengths.map((l) => <th key={l} className="font-normal text-muted-foreground px-2">{fmtLength(l)}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {m.locales.map((loc) => (
                      <tr key={loc}>
                        <th className="text-left font-mono px-2">{loc}</th>
                        {m.lengths.map((l) => {
                          const a = m.cells[cellKey(loc, l)];
                          return (
                            <td key={l}>
                              {a ? (
                                <Link to={`/p/${id}/assets/${a.id}`} className="flex min-h-[44px] min-w-[64px] items-center justify-center rounded-lg bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200 hover:opacity-80"
                                  title={`${m.creative} · ${loc} · ${fmtLength(l)}${a.caption_text ? ' · mit Caption' : ' · ohne Caption'}`}>
                                  ✓{a.caption_text ? '' : '*'}
                                </Link>
                              ) : (
                                <span className="flex min-h-[44px] min-w-[64px] items-center justify-center rounded-lg bg-page text-muted-foreground" title="fehlt">–</span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
          <p className="text-xs text-muted-foreground">✓ vorhanden · ✓* ohne Caption · – fehlt</p>
        </section>
      )}

      <section className="flex flex-col gap-2" aria-label="Alle Medien">
        {assets.data && list.length === 0 && <p className={`${card} text-muted-foreground`}>Noch keine Medien{search || campaignFilter ? ' für diese Auswahl' : ''}.</p>}
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((a) => (
            <Link key={a.id} to={`/p/${id}/assets/${a.id}`} className="min-w-0 rounded-2xl bg-card p-3 flex gap-3 hover:ring-2 hover:ring-primary" data-testid="asset-card">
              <div className="h-20 w-20 shrink-0 rounded-lg bg-page overflow-hidden flex items-center justify-center">
                {a.thumb_url ? <img src={a.thumb_url} alt="" className="h-full w-full object-cover" loading="lazy" referrerPolicy="no-referrer" /> : <Film className="h-6 w-6 text-muted-foreground" aria-hidden />}
              </div>
              <div className="flex min-w-0 flex-col gap-1">
                <span className="font-medium truncate">{a.title || a.creative || 'Ohne Titel'}</span>
                <span className="text-xs text-muted-foreground truncate">
                  {a.creative ? `${a.creative} · ${a.locale} · ${fmtLength(a.length_s)}` : ASSET_SOURCE_LABELS[a.source]}{a.format ? ` · ${a.format}` : ''}
                </span>
                <span className="text-xs text-muted-foreground truncate">{campaignName(a.campaign_id)}{a.post_count ? ` · an ${a.post_count} Beitrag${a.post_count === 1 ? '' : 'en'}` : ''}</span>
                {a.tags.length > 0 && <span className="text-xs truncate">{a.tags.map((t) => `#${t}`).join(' ')}</span>}
              </div>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
