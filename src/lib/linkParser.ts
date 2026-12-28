/**
 * Zerlegt eingefügten Text in Links – eine Zeile pro Link.
 * Erlaubt sind z. B.:
 *   https://example.com
 *   Studie zu KI | https://example.com
 *   Studie zu KI - https://example.com - kurze Beschreibung
 *   www.example.com   (https:// wird ergänzt)
 * Text vor der URL wird Titel, Text danach Beschreibung.
 * Ohne Titel wird der Domainname verwendet.
 */
export interface ParsedLink {
  title: string;
  url: string;
  description: string;
}

const URL_RE = /(?:https?:\/\/|www\.)[^\s<>"|]+/i;

/**
 * Macht aus einer eingegebenen Adresse eine vollständige http(s)-URL.
 * "www.test.de" und "test.de/seite" bekommen https:// vorne dran.
 * Gibt null zurück, wenn es keine gültige Webadresse ist (z. B. "javascript:").
 */
export function normalizeUrl(input: string): string | null {
  let value = input.trim();
  if (!value) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(value)) {
    // Ohne Schema nur, wenn es wie ein Domainname aussieht
    if (!/^[\w-]+(\.[\w-]+)*\.[a-z]{2,}(?::\d+)?([/?#]|$)/i.test(value)) return null;
    value = `https://${value}`;
  }
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    if (!url.hostname.includes('.')) return null;
    return value;
  } catch {
    return null;
  }
}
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
    const url = normalizeUrl(m[0].replace(/[.,;:!?)\]]+$/, ''));
    if (!url) {
      skipped.push(line);
      continue;
    }
    const host = new URL(url).hostname.replace(/^www\./, '');
    if (seen.has(url)) continue;
    seen.add(url);

    const before = line.slice(0, m.index).replace(TRIM_SEP, '');
    const after = line.slice(m.index + m[0].length).replace(TRIM_SEP, '');
    links.push({ title: before || host, url, description: after });
  }
  return { links, skipped };
}
