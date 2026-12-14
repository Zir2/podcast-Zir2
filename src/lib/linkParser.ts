/**
 * Zerlegt eingefügten Text in Links – eine Zeile pro Link.
 * Erlaubt sind z. B.:
 *   https://example.com
 *   Studie zu KI | https://example.com
 *   Studie zu KI - https://example.com - kurze Beschreibung
 * Text vor der URL wird Titel, Text danach Beschreibung.
 * Ohne Titel wird der Domainname verwendet.
 */
export interface ParsedLink {
  title: string;
  url: string;
  description: string;
}

const URL_RE = /https?:\/\/[^\s<>"]+/i;
const TRIM_SEP = /^[\s|:;,–—-]+|[\s|:;,–—-]+$/g;

export function parseLinks(text: string): { links: ParsedLink[]; skipped: string[] } {
  const links: ParsedLink[] = [];
  const skipped: string[] = [];
  const seen = new Set<string>();

  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const m = line.match(URL_RE);
    if (!m || m.index === undefined) {
      skipped.push(line);
      continue;
    }
    // Satzzeichen am Ende gehören meist nicht zur URL
    const url = m[0].replace(/[.,;:!?)\]]+$/, '');
    let host: string;
    try {
      host = new URL(url).hostname.replace(/^www\./, '');
    } catch {
      skipped.push(line);
      continue;
    }
    if (seen.has(url)) continue;
    seen.add(url);

    const before = line.slice(0, m.index).replace(TRIM_SEP, '');
    const after = line.slice(m.index + m[0].length).replace(TRIM_SEP, '');
    links.push({ title: before || host, url, description: after });
  }
  return { links, skipped };
}
