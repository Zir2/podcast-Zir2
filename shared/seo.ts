// Seitentitel und Beschreibungen. Der Server setzt sie in die ausgelieferte
// index.html ein (Vorschauen in WhatsApp & Co. fuehren kein JavaScript aus),
// das Frontend nutzt dieselben Werte beim Navigieren.

export const SITE_URL = 'https://www.zukunft-ist-relativ.de';
export const SITE_NAME = 'Zukunft ist relativ';
export const FEED_URL = 'https://anchor.fm/s/10b01ce38/podcast/rss';
export const DEFAULT_IMAGE = `${SITE_URL}/a-modern-podcast-cover-design-featuring-_rBTAtIGJReKEy0JWYXpUGA_HW6dYoa6STur4vqvdLqtRA.jpeg`;

export const HOME_META = {
  title: 'Zukunft ist relativ | Der Podcast über KI und Zukunft',
  description:
    'Zwei Freunde diskutieren über KI, Jobs, Schule, Überwachung, Liebe und ewiges Leben: frech, nachdenklich und jeden Dienstag neu.',
};

export const EPISODES_META = {
  title: 'Alle Folgen | Zukunft ist relativ',
  description:
    'Alle Folgen von „Zukunft ist relativ“: der Podcast über KI und Jobs, Schule, Überwachung, Liebe und ewiges Leben. Durchsuchen und reinhören.',
};

/** Kuerzt an einer Wortgrenze. */
export function truncate(text: string, max: number): string {
  const line = text.replace(/\s+/g, ' ').trim();
  if (line.length <= max) return line;
  const cut = line.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > 0 ? cut.slice(0, space) : cut).replace(/[\s,;:–-]+$/, '')}…`;
}

/** Ohne die fuehrende "#34", die Nummer steht hinten als "Folge 34". */
export function episodeTitle(title: string, episode: number): string {
  return `${truncate(title.replace(/^#\d+\s*/, ''), 48)} | Folge ${episode}`;
}

/** Ohne Begruessung, die in jeder Folge gleich klingt. */
export function episodeDescription(description: string): string {
  const text = description
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^Hey,? hey,? hey!\s*/i, '')
    .replace(/^Willkommen zurück[^.!?]*[.!?]\s*/i, '');
  return truncate(text, 155);
}
