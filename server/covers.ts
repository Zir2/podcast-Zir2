import sharp from 'sharp';

// Die Cover kommen in 3000 x 3000 vom Podcast-Hoster. Der Server holt jedes
// einmal, verkleinert es und behaelt das Ergebnis im Speicher (je Bild wenige
// Kilobyte). Nach einem Neustart wird beim ersten Abruf neu gerechnet.

export const COVER_WIDTHS = [192, 640, 1200] as const;
export type CoverWidth = (typeof COVER_WIDTHS)[number];

const MAX_BYTES = 15 * 1024 * 1024;

export interface Cover {
  body: ArrayBuffer;
  type: 'image/webp' | 'image/jpeg';
}

export function createCoverCache(fetchImage: typeof fetch = fetch) {
  const cache = new Map<string, Promise<Cover>>();

  async function load(url: string, width: CoverWidth): Promise<Cover> {
    if (!/^https?:\/\//i.test(url)) throw new Error('Keine Web-Adresse');
    const response = await fetchImage(url, { signal: AbortSignal.timeout(15_000) });
    if (!response.ok) throw new Error(`Bild-Server antwortet mit ${response.status}`);
    if (Number(response.headers.get('content-length') ?? 0) > MAX_BYTES) throw new Error('Bild zu gross');
    const source = Buffer.from(await response.arrayBuffer());
    if (source.length > MAX_BYTES) throw new Error('Bild zu gross');

    const image = sharp(source).rotate().resize({ width, withoutEnlargement: true });
    // Die grosse Fassung ist fuer Link-Vorschauen: JPEG versteht jede App
    const jpeg = width === 1200;
    const output = await (jpeg ? image.jpeg({ quality: 82 }) : image.webp({ quality: 80 })).toBuffer();
    return { body: new Uint8Array(output).buffer, type: jpeg ? 'image/jpeg' : 'image/webp' };
  }

  return (url: string, width: CoverWidth): Promise<Cover> => {
    const key = `${width} ${url}`;
    let cover = cache.get(key);
    if (!cover) {
      cover = load(url, width);
      cache.set(key, cover);
      // Fehlschlaege nicht behalten, beim naechsten Abruf neu versuchen
      cover.catch(() => cache.delete(key));
    }
    return cover;
  };
}
