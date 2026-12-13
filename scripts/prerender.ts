/**
 * Erzeugt nach dem Build fertige HTML-Seiten, damit Suchmaschinen und
 * KI-Crawler ohne JavaScript die Inhalte sehen:
 *   dist/index.html             Startseite mit Folgenliste
 *   dist/episoden/index.html    Folgenübersicht
 *   dist/episode/<nr>/index.html  pro Folge: Titel, Beschreibung, Transkript
 *   dist/llms.txt               Kurzbeschreibung für KI-Systeme
 *
 * Die React-App ersetzt den Inhalt von #root beim Laden wie bisher;
 * Besucher mit JavaScript sehen also die gewohnte Seite.
 * Fehlen Umgebungsvariablen oder ist Supabase nicht erreichbar, bricht
 * das Skript nicht den Build ab, sondern lässt dist unverändert.
 */
import { createClient } from '@supabase/supabase-js';
import * as fs from 'fs';
import * as path from 'path';
import { config } from 'dotenv';

config();

const BASE_URL = 'https://www.zukunft-ist-relativ.de';
const SHOW_NAME = 'Zukunft ist relativ – Der KI Podcast';
const SHOW_DESCRIPTION =
  'Der Podcast über das neue KI-Zeitalter. Patrick und Tobias sprechen alle zwei Wochen über KI, Gesellschaft, Technologie und Zukunft.';
const DIST = path.join(process.cwd(), 'dist');

interface EpisodeRow {
  id: string;
  episode: number;
  title: string;
  description: string | null;
  published_date: string;
  duration_minutes: number | null;
  audio_url: string | null;
  cover_image: string | null;
  episode_url: string | null;
}

interface TranscriptionRow {
  episode_id: string;
  transcription_text: string | null;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** JSON für <script type="application/ld+json">, sicher gegen "</script>". */
export function jsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

export function firstSentence(text: string, max = 160): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const lastStop = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
  return (lastStop > 60 ? cut.slice(0, lastStop + 1) : cut.replace(/\s+\S*$/, '') + ' …').trim();
}

/** Teilt ein Transkript in lesbare Absätze. */
export function toParagraphs(text: string, sentencesPerParagraph = 5): string[] {
  const blocks = text.split(/\n\s*\n/).map(b => b.replace(/\s+/g, ' ').trim()).filter(Boolean);
  if (blocks.length > 1) return blocks;
  const sentences = (blocks[0] || '').split(/(?<=[.!?])\s+/);
  const paragraphs: string[] = [];
  for (let i = 0; i < sentences.length; i += sentencesPerParagraph) {
    paragraphs.push(sentences.slice(i, i + sentencesPerParagraph).join(' '));
  }
  return paragraphs.filter(Boolean);
}

function isoDate(value: string): string {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().split('T')[0];
}

function germanDate(value: string): string {
  const d = new Date(value);
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleDateString('de-DE', { year: 'numeric', month: 'long', day: 'numeric' });
}

interface PageOptions {
  title: string;
  description: string;
  url: string;
  jsonLd: unknown;
  body: string;
}

/** Setzt Titel, Beschreibung, Canonical, Open Graph und Inhalt in die Vorlage. */
export function renderPage(template: string, opts: PageOptions): string {
  const title = escapeHtml(opts.title);
  const description = escapeHtml(opts.description);
  const url = escapeHtml(opts.url);

  let html = template
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${title}</title>`)
    .replace(/(<meta name="description" content=")[^"]*(")/, `$1${description}$2`)
    .replace(/(<meta property="og:title" content=")[^"]*(")/, `$1${title}$2`)
    .replace(/(<meta property="og:description" content=")[^"]*(")/, `$1${description}$2`)
    .replace(/(<meta property="og:url" content=")[^"]*(")/, `$1${url}$2`)
    .replace(/(<meta name="twitter:title" content=")[^"]*(")/, `$1${title}$2`)
    .replace(/(<meta name="twitter:description" content=")[^"]*(")/, `$1${description}$2`);

  const headExtra =
    `    <link rel="canonical" href="${url}" />\n` +
    `    <script type="application/ld+json">${jsonLd(opts.jsonLd)}</script>\n`;
  html = html.replace('</head>', `${headExtra}  </head>`);

  const root = '<div id="root"></div>';
  if (!html.includes(root)) throw new Error('Vorlage enthält kein <div id="root"></div>');
  return html.replace(root, `<div id="root"><div data-prerender="true">${opts.body}</div></div>`);
}

function episodeUrl(n: number): string {
  return `${BASE_URL}/episode/${n}`;
}

function episodeListHtml(episodes: EpisodeRow[]): string {
  const items = episodes
    .map(e => {
      const desc = e.description ? ` – ${escapeHtml(firstSentence(e.description))}` : '';
      return `<li><a href="/episode/${e.episode}">#${e.episode} ${escapeHtml(e.title)}</a>${desc}</li>`;
    })
    .join('\n');
  return `<ul>\n${items}\n</ul>`;
}

const seriesLd = {
  '@type': 'PodcastSeries',
  name: SHOW_NAME,
  url: BASE_URL,
  inLanguage: 'de',
  author: [
    { '@type': 'Person', name: 'Patrick' },
    { '@type': 'Person', name: 'Tobias' },
  ],
};

export function renderEpisode(template: string, e: EpisodeRow, transcript: string | null): string {
  const description = e.description ? firstSentence(e.description) : SHOW_DESCRIPTION;
  const paragraphs = transcript ? toParagraphs(transcript) : [];
  const meta = [germanDate(e.published_date), e.duration_minutes ? `${e.duration_minutes} Minuten` : '']
    .filter(Boolean)
    .join(' · ');

  const body = [
    `<header><p><a href="/">${escapeHtml(SHOW_NAME)}</a> · <a href="/episoden">Alle Folgen</a></p></header>`,
    '<main>',
    `<article>`,
    `<h1>#${e.episode} ${escapeHtml(e.title)}</h1>`,
    meta ? `<p>${escapeHtml(meta)}</p>` : '',
    e.description ? `<p>${escapeHtml(e.description)}</p>` : '',
    e.episode_url ? `<p><a href="${escapeHtml(e.episode_url)}">Folge anhören</a></p>` : '',
    paragraphs.length
      ? `<section><h2>Transkript</h2>\n${paragraphs.map(p => `<p>${escapeHtml(p)}</p>`).join('\n')}</section>`
      : '',
    '</article>',
    '</main>',
  ]
    .filter(Boolean)
    .join('\n');

  const ld: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'PodcastEpisode',
    name: e.title,
    episodeNumber: e.episode,
    url: episodeUrl(e.episode),
    inLanguage: 'de',
    partOfSeries: seriesLd,
  };
  if (e.description) ld.description = e.description;
  const published = isoDate(e.published_date);
  if (published) ld.datePublished = published;
  if (e.duration_minutes) ld.timeRequired = `PT${e.duration_minutes}M`;
  if (e.audio_url) ld.associatedMedia = { '@type': 'MediaObject', contentUrl: e.audio_url };
  if (e.cover_image) ld.image = e.cover_image;
  if (transcript) ld.transcript = transcript;

  return renderPage(template, {
    title: `#${e.episode} ${e.title} – Zukunft ist relativ`,
    description,
    url: episodeUrl(e.episode),
    jsonLd: ld,
    body,
  });
}

export function renderLlmsTxt(episodes: EpisodeRow[], withTranscript: Set<string>): string {
  const lines = [
    `# ${SHOW_NAME}`,
    '',
    `> ${SHOW_DESCRIPTION}`,
    '',
    `Webseite: ${BASE_URL}`,
    'Sprache: Deutsch',
    'Jede Folgenseite enthält Beschreibung und, wo vorhanden, das vollständige Transkript.',
    '',
    '## Folgen',
    '',
    ...episodes.map(e => {
      const desc = e.description ? `: ${firstSentence(e.description)}` : '';
      const t = withTranscript.has(e.id) ? ' (mit Transkript)' : '';
      return `- [#${e.episode} ${e.title}](${episodeUrl(e.episode)})${t}${desc}`;
    }),
    '',
  ];
  return lines.join('\n');
}

function writeFile(relPath: string, content: string) {
  const full = path.join(DIST, relPath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content);
}

async function main() {
  const templatePath = path.join(DIST, 'index.html');
  if (!fs.existsSync(templatePath)) {
    console.warn('⚠ Prerender übersprungen: dist/index.html fehlt (erst "vite build" ausführen).');
    return;
  }

  const supabaseUrl = process.env.VITE_SUPABASE_URL;
  const supabaseKey = process.env.VITE_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseKey) {
    console.warn('⚠ Prerender übersprungen: VITE_SUPABASE_URL oder VITE_SUPABASE_ANON_KEY fehlt.');
    return;
  }

  const supabase = createClient(supabaseUrl, supabaseKey);

  const { data: episodes, error } = await supabase
    .from('episodes')
    .select('id, episode, title, description, published_date, duration_minutes, audio_url, cover_image, episode_url')
    .eq('is_preview', false)
    .order('episode', { ascending: false });

  if (error || !episodes) {
    console.warn('⚠ Prerender übersprungen: Folgen konnten nicht geladen werden.', error?.message ?? '');
    return;
  }

  const { data: transcriptions, error: tError } = await supabase
    .from('episode_transcriptions')
    .select('episode_id, transcription_text');
  if (tError) console.warn('⚠ Transkripte konnten nicht geladen werden, Seiten ohne Transkript.', tError.message);

  const transcriptByEpisode = new Map<string, string>();
  for (const t of (transcriptions || []) as TranscriptionRow[]) {
    if (t.transcription_text?.trim()) transcriptByEpisode.set(t.episode_id, t.transcription_text);
  }

  const template = fs.readFileSync(templatePath, 'utf-8');
  const rows = episodes as EpisodeRow[];

  for (const e of rows) {
    writeFile(path.join('episode', String(e.episode), 'index.html'),
      renderEpisode(template, e, transcriptByEpisode.get(e.id) ?? null));
  }

  const listLd = {
    '@context': 'https://schema.org',
    ...seriesLd,
    description: SHOW_DESCRIPTION,
  };

  writeFile(path.join('episoden', 'index.html'), renderPage(template, {
    title: 'Alle Folgen – Zukunft ist relativ',
    description: `Alle ${rows.length} Folgen von ${SHOW_NAME}, mit Beschreibung und Transkript.`,
    url: `${BASE_URL}/episoden`,
    jsonLd: listLd,
    body: `<main><h1>Alle Folgen</h1>\n${episodeListHtml(rows)}</main>`,
  }));

  // Startseite zuletzt überschreiben, weil sie die Vorlage für alle anderen ist.
  const homeTitle = template.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? SHOW_NAME;
  writeFile('index.html', renderPage(template, {
    title: homeTitle,
    description: SHOW_DESCRIPTION,
    url: `${BASE_URL}/`,
    jsonLd: listLd,
    body: `<main><h1>${escapeHtml(SHOW_NAME)}</h1>\n<p>${escapeHtml(SHOW_DESCRIPTION)}</p>\n<h2>Folgen</h2>\n${episodeListHtml(rows)}</main>`,
  }));

  const withTranscript = new Set(rows.filter(e => transcriptByEpisode.has(e.id)).map(e => e.id));
  writeFile('llms.txt', renderLlmsTxt(rows, withTranscript));

  console.log(`✓ Prerender: ${rows.length} Folgenseiten (${withTranscript.size} mit Transkript), Übersicht, Startseite, llms.txt`);
}

// Nur ausführen, wenn direkt gestartet (nicht beim Import im Test).
if (process.argv[1] && path.resolve(process.argv[1]).endsWith(path.join('scripts', 'prerender.ts'))) {
  main().catch(err => {
    console.warn("⚠ Prerender fehlgeschlagen, der Build läuft ohne vorgerenderte Seiten weiter:", err);
  });
}
