import { desc, eq } from 'drizzle-orm';
import type { Db } from './db.ts';
import { episodes as episodesTable } from './schema.ts';

export const SITE_URL = 'https://www.zukunft-ist-relativ.de';

// Ersetzt scripts/generate-sitemap.ts: Die Sitemap entsteht jetzt bei jedem
// Abruf aus der Datenbank, statt beim Build eingebacken zu werden. Neue
// Episoden aus dem RSS-Sync stehen damit sofort drin, ohne neuen Deploy.
export async function buildSitemap(db: Db): Promise<string> {
  const episodes = await db
    .select({ episode: episodesTable.episode, published_date: episodesTable.published_date })
    .from(episodesTable)
    .where(eq(episodesTable.is_preview, false))
    .orderBy(desc(episodesTable.episode));
  const today = new Date().toISOString().split('T')[0];

  const pages = [
    { loc: `${SITE_URL}/`, lastmod: today, changefreq: 'weekly', priority: '1.0' },
    { loc: `${SITE_URL}/episoden`, lastmod: today, changefreq: 'weekly', priority: '0.9' },
    ...episodes.map((e) => ({
      loc: `${SITE_URL}/episode/${e.episode}`,
      lastmod: e.published_date.split('T')[0],
      changefreq: 'monthly',
      priority: '0.8',
    })),
  ];

  const urls = pages
    .map(
      (p) => `
  <url>
    <loc>${p.loc}</loc>
    <lastmod>${p.lastmod}</lastmod>
    <changefreq>${p.changefreq}</changefreq>
    <priority>${p.priority}</priority>
  </url>`
    )
    .join('');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}
</urlset>
`;
}
