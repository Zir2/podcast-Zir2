import { Helmet } from 'react-helmet-async';
import { useLocation } from 'react-router-dom';
import { DEFAULT_IMAGE, HOME_META, SITE_NAME, SITE_URL } from '../../shared/seo';

interface SEOProps {
  title?: string;
  description?: string;
  ogImage?: string;
  ogType?: string;
  publishedTime?: string;
  /** Fuer Seiten, die nicht in Suchmaschinen gehoeren. */
  noindex?: boolean;
}

// Suchmaschinen und Vorschauen erwarten eine Zeile ohne Umbrueche.
const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();

export default function SEO({
  title = HOME_META.title,
  description = HOME_META.description,
  ogImage = DEFAULT_IMAGE,
  ogType = 'website',
  publishedTime,
  noindex = false,
}: SEOProps) {
  // Immer die www-Adresse und ohne Zusaetze wie ?utm=…
  const { pathname } = useLocation();
  const url = SITE_URL + (pathname.replace(/\/+$/, '') || '/');
  const text = oneLine(description);

  return (
    <Helmet>
      <title>{title}</title>
      <meta name="description" content={text} />
      <meta name="robots" content={noindex ? 'noindex, nofollow' : 'index, follow'} />
      {!noindex && <link rel="canonical" href={url} />}

      <meta property="og:title" content={title} />
      <meta property="og:description" content={text} />
      <meta property="og:image" content={ogImage} />
      <meta property="og:url" content={url} />
      <meta property="og:type" content={ogType} />
      <meta property="og:site_name" content={SITE_NAME} />
      <meta property="og:locale" content="de_DE" />

      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={title} />
      <meta name="twitter:description" content={text} />
      <meta name="twitter:image" content={ogImage} />

      {publishedTime && <meta property="article:published_time" content={publishedTime} />}
    </Helmet>
  );
}
