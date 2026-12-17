import type { Asset, AssetSource } from '../shared/media.ts';

// Formularwerte als Text - erst beim Senden in API-Felder umgewandelt.
export interface AssetDraft {
  url: string;
  title: string;
  tags: string;
  campaign_id: string;
  source: AssetSource;
  creative: string;
  length_s: string;
  locale: string;
  format: string;
  thumb_url: string;
}

export const EMPTY_DRAFT: AssetDraft = {
  url: '', title: '', tags: '', campaign_id: '', source: 'manual_upload', creative: '', length_s: '', locale: 'de', format: '', thumb_url: '',
};

export function draftOf(a: Asset): AssetDraft {
  return {
    url: a.url, title: a.title, tags: a.tags.join(', '), campaign_id: a.campaign_id ?? '', source: a.source,
    creative: a.creative ?? '', length_s: a.length_s == null ? '' : String(a.length_s), locale: a.locale ?? '',
    format: a.format, thumb_url: a.thumb_url ?? '',
  };
}

export function draftBody(d: AssetDraft) {
  return {
    url: d.url.trim(), title: d.title, tags: d.tags, campaign_id: d.campaign_id || null, source: d.source,
    creative: d.creative.trim() || null, length_s: d.length_s.trim() ? Number(d.length_s) : null,
    locale: d.locale.trim() || null, format: d.format, thumb_url: d.thumb_url.trim() || null,
  };
}
