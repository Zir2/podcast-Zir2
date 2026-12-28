import { ASSET_SOURCES, ASSET_SOURCE_LABELS, type AssetSource } from '../../shared/media.ts';
import type { AssetDraft } from '../assetDraft.ts';
import type { Campaign } from '../../shared/planning.ts';
import { input } from '../ui.ts';

export function AssetFields({ draft, set, campaigns }: {
  draft: AssetDraft;
  set: (patch: Partial<AssetDraft>) => void;
  campaigns: Campaign[];
}) {
  const isVariant = draft.creative.trim() !== '';
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="flex flex-col gap-1 text-sm sm:col-span-2">Link zum Medium (Pflicht)
        <input className={input} type="url" required value={draft.url} placeholder="https://drive.google.com/…" onChange={(e) => set({ url: e.target.value })} />
      </label>
      <label className="flex flex-col gap-1 text-sm">Titel
        <input className={input} value={draft.title} maxLength={300} onChange={(e) => set({ title: e.target.value })} />
      </label>
      <label className="flex flex-col gap-1 text-sm">Tags (durch Komma getrennt)
        <input className={input} value={draft.tags} placeholder="ki, hook" onChange={(e) => set({ tags: e.target.value })} />
      </label>
      <label className="flex flex-col gap-1 text-sm">Kampagne{isVariant ? ' (Pflicht für Varianten)' : ''}
        <select className={input} value={draft.campaign_id} onChange={(e) => set({ campaign_id: e.target.value })}>
          <option value="">– keine –</option>
          {campaigns.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm">Herkunft
        <select className={input} value={draft.source} onChange={(e) => set({ source: e.target.value as AssetSource })}>
          {ASSET_SOURCES.map((s) => <option key={s} value={s}>{ASSET_SOURCE_LABELS[s]}</option>)}
        </select>
      </label>
      <fieldset className="sm:col-span-2 grid gap-3 sm:grid-cols-3 rounded-xl border border-border p-3">
        <legend className="px-1 text-sm font-medium">Variante (optional)</legend>
        <label className="flex flex-col gap-1 text-sm">Konzept
          <input className={input} value={draft.creative} placeholder="clip-1" onChange={(e) => set({ creative: e.target.value })} />
        </label>
        <label className="flex flex-col gap-1 text-sm">Länge in Sekunden
          <input className={input} inputMode="numeric" value={draft.length_s} onChange={(e) => set({ length_s: e.target.value.replace(/[^\d]/g, '') })} />
        </label>
        <label className="flex flex-col gap-1 text-sm">Sprache
          <input className={input} value={draft.locale} placeholder="de" onChange={(e) => set({ locale: e.target.value })} />
        </label>
        <p className="sm:col-span-3 text-xs text-muted-foreground">
          Mit Konzept wird es eine Variante: Kampagne, Länge und Sprache sind dann Pflicht. Gibt es die Variante schon,
          ersetzt der neue Link den alten. Titel, Tags und Kampagne gelten für alle Varianten des Konzepts.
        </p>
      </fieldset>
      <label className="flex flex-col gap-1 text-sm">Format
        <input className={input} value={draft.format} maxLength={40} placeholder="9:16" onChange={(e) => set({ format: e.target.value })} />
      </label>
      <label className="flex flex-col gap-1 text-sm">Vorschaubild-Link (optional)
        <input className={input} type="url" value={draft.thumb_url} onChange={(e) => set({ thumb_url: e.target.value })} />
      </label>
    </div>
  );
}
