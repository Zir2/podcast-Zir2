import { Activity, Leaf, Music, Podcast, Radio, Rss, Sparkles, Waves, type LucideIcon } from 'lucide-react';

// Icons, die src/data/content.ts beim Namen nennt. Bewusst eine feste Liste:
// `import * as Icons from 'lucide-react'` zog frueher die ganze Bibliothek
// (ueber 1 MB) ins Haupt-Bundle. Neues Icon in content.ts → hier ergaenzen.
const CONTENT_ICONS: Record<string, LucideIcon> = {
  activity: Activity,
  leaf: Leaf,
  music: Music,
  podcast: Podcast,
  radio: Radio,
  rss: Rss,
  sparkles: Sparkles,
  waves: Waves,
};

export function contentIcon(name: string): LucideIcon | undefined {
  return CONTENT_ICONS[name.toLowerCase()];
}
