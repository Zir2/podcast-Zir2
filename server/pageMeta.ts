import { and, eq } from 'drizzle-orm';
import type { Db } from './db.ts';
import { episodes } from './schema.ts';
import {
  DEFAULT_IMAGE,
  EPISODES_META,
  HOME_META,
  SITE_NAME,
  SITE_URL,
  episodeDescription,
  episodeTitle,
} from '../shared/seo.ts';

export interface PageMeta {
  status: 200 | 404;
  title: string;
  description: string;
  path: string;
  image?: string;
  type?: 'website' | 'article';
  noindex?: boolean;
}

const NOT_FOUND: Omit<PageMeta, 'path'> = {
  status: 404,
  title: `Seite nicht gefunden | ${SITE_NAME}`,
  description: HOME_META.description,
  noindex: true,
};

/**
 * Welche Angaben gehoeren zu dieser Adresse? Neue Seiten im Frontend muessen
 * auch hier stehen, sonst antwortet der Server mit 404.
 */
export async function pageMeta(db: Db, requestPath: string): Promise<PageMeta> {
  const path = requestPath.length > 1 ? requestPath.replace(/\/+$/, '') : requestPath;

  if (path === '/') return { status: 200, path, ...HOME_META };
  if (path === '/episoden') return { status: 200, path, ...EPISODES_META };
  if (path === '/login' || path === '/admin' || path.startsWith('/admin/')) {
    return { status: 200, path, title: SITE_NAME, description: HOME_META.description, noindex: true };
  }

  const number = /^\/episode\/(\d{1,6})$/.exec(path)?.[1];
  if (number) {
    const [episode] = await db
      .select({
        episode: episodes.episode,
        title: episodes.title,
        description: episodes.description,
        cover_image: episodes.cover_image,
      })
      .from(episodes)
      .where(and(eq(episodes.episode, Number(number)), eq(episodes.is_preview, false)))
      .limit(1);
    if (episode) {
      return {
        status: 200,
        path,
        title: episodeTitle(episode.title, episode.episode),
        description: episodeDescription(episode.description),
        image: episode.cover_image ? `${SITE_URL}/api/cover/${episode.episode}?w=1200` : undefined,
        type: 'article',
      };
    }
  }

  return { ...NOT_FOUND, path };
}

const escapeHtml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Ersetzt den Block zwischen <!--seo--> und <!--/seo--> in index.html. */
export function renderPage(html: string, meta: PageMeta): string {
  const title = escapeHtml(meta.title);
  const description = escapeHtml(meta.description);
  const url = escapeHtml(SITE_URL + meta.path);
  const image = escapeHtml(meta.image || DEFAULT_IMAGE);
  // data-rh: So erkennt react-helmet die Angaben und ersetzt sie, statt sie zu verdoppeln.
  const tag = (kind: 'name' | 'property', key: string, value: string) =>
    `<meta data-rh="true" ${kind}="${key}" content="${value}" />`;

  const block = [
    `<title>${title}</title>`,
    tag('name', 'description', description),
    tag('name', 'robots', meta.noindex ? 'noindex, nofollow' : 'index, follow'),
    meta.status === 200 && !meta.noindex ? `<link data-rh="true" rel="canonical" href="${url}" />` : '',
    tag('property', 'og:type', meta.type ?? 'website'),
    tag('property', 'og:site_name', SITE_NAME),
    tag('property', 'og:locale', 'de_DE'),
    tag('property', 'og:url', url),
    tag('property', 'og:title', title),
    tag('property', 'og:description', description),
    tag('property', 'og:image', image),
    tag('name', 'twitter:card', 'summary_large_image'),
    tag('name', 'twitter:title', title),
    tag('name', 'twitter:description', description),
    tag('name', 'twitter:image', image),
  ]
    .filter(Boolean)
    .join('\n    ');

  // Funktion als Ersatz: "$" in Titeln darf nicht als Platzhalter gelten
  return html.replace(/<!--seo-->[\s\S]*<!--\/seo-->/, () => `<!--seo-->\n    ${block}\n    <!--/seo-->`);
}
