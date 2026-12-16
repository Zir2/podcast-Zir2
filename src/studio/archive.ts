import { normalizeUrl, parseLinks } from '../lib/linkParser';
import { repo } from './repo';

/**
 * Archiv der erschienenen Folgen mit Transkript und weiterführenden Links, für
 * Volltextsuche, Dopplungs-Check und Themenfinder. Gesucht wird im Browser —
 * bei einigen Dutzend Folgen schnell genug und ohne eigene Datenbankfunktion.
 */
export interface ArchiveLink {
  title: string;
  url: string;
  description: string;
}

export interface ArchiveEpisode {
  id: string;
  number: number;
  title: string;
  description: string;
  date: string;
  transcript: string;
  links?: ArchiveLink[];
}

/** Gesammelter Link mit Herkunft (erschienene Folge oder geplantes Studio-Thema). */
export interface CollectedLink extends ArchiveLink {
  episodeNumber: number | null;
  topicId: string | null;
  contextTitle: string;
}

const URL_NOISE = new Set(['http', 'https', 'www', 'com', 'org', 'net', 'html', 'htm', 'php', 'pdf']);

/** Macht auch Domain- und Pfad-Wörter einer URL für Token-Suche und Ähnlichkeit nutzbar. */
export function linkSearchText(link: Pick<ArchiveLink, 'title' | 'url' | 'description'>): string {
  const urlParts = link.url
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .split(/[^a-zäöüß0-9-]+/)
    .filter(p => p.length >= 3 && !URL_NOISE.has(p));
  return [link.title, link.description, urlParts.join(' ')].filter(Boolean).join(' ');
}

function mergeUniqueLinks(...groups: ArchiveLink[][]): ArchiveLink[] {
  const seen = new Set<string>();
  const out: ArchiveLink[] = [];
  for (const group of groups) {
    for (const raw of group) {
      const norm = normalizeUrl(raw.url);
      if (!norm) continue;
      const key = norm.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        title: raw.title.trim() || new URL(norm).hostname.replace(/^www\./, ''),
        url: norm,
        description: raw.description?.trim() ?? '',
      });
    }
  }
  return out;
}

let cache: Promise<ArchiveEpisode[]> | null = null;

export function clearArchiveCache() {
  cache = null;
}

export function loadArchive(): Promise<ArchiveEpisode[]> {
  cache ??= (async () => {
    const [eps, trs, epLinks, topics, facts] = await Promise.all([
      repo.list<Record<string, unknown>>('episodes', { eq: { is_preview: false } }),
      repo.list<Record<string, unknown>>('episode_transcriptions'),
      repo.list<Record<string, unknown>>('episode_links', { order: 'display_order' }).catch(() => []),
      repo.list<Record<string, unknown>>('studio_topics').catch(() => []),
      repo.list<Record<string, unknown>>('studio_facts').catch(() => []),
    ]);
    const byEpisode = new Map(trs.map(t => [t.episode_id as string, (t.transcription_text as string) ?? '']));

    const linksByEpisodeId = new Map<string, ArchiveLink[]>();
    for (const l of epLinks) {
      const epId = String(l.episode_id ?? '');
      const url = String(l.url ?? '').trim();
      if (!epId || !url) continue;
      if (!linksByEpisodeId.has(epId)) linksByEpisodeId.set(epId, []);
      linksByEpisodeId.get(epId)!.push({
        title: String(l.title ?? '').trim(),
        url,
        description: String(l.description ?? '').trim(),
      });
    }

    // Zusätzlich Quellen aus Studio-Fakten (außer als falsch markiert) und URLs aus Recherche-Notizen je Folgennummer
    const factsByTopicId = new Map<string, ArchiveLink[]>();
    for (const f of facts) {
      if (f.status === 'falsch') continue;
      const tId = String(f.topic_id ?? '');
      const url = String(f.source_url ?? '').trim();
      if (!tId || !url) continue;
      if (!factsByTopicId.has(tId)) factsByTopicId.set(tId, []);
      factsByTopicId.get(tId)!.push({
        title: String(f.source_title ?? '').trim(),
        url,
        description: String(f.claim ?? '').trim(),
      });
    }

    const studioLinksByNumber = new Map<number, ArchiveLink[]>();
    for (const t of topics) {
      const nr = typeof t.episode_number === 'number' ? t.episode_number : null;
      if (nr === null) continue;
      const tId = String(t.id ?? '');
      const fromNotes = typeof t.notes === 'string' ? parseLinks(t.notes).links : [];
      const fromFacts = factsByTopicId.get(tId) ?? [];
      const combined = mergeUniqueLinks(studioLinksByNumber.get(nr) ?? [], fromFacts, fromNotes);
      if (combined.length > 0) studioLinksByNumber.set(nr, combined);
    }

    return eps
      .map(e => {
        const id = e.id as string;
        const number = e.episode as number;
        return {
          id,
          number,
          title: (e.title as string) ?? '',
          description: (e.description as string) ?? '',
          date: String(e.published_date ?? '').slice(0, 10),
          transcript: byEpisode.get(id) ?? '',
          links: mergeUniqueLinks(linksByEpisodeId.get(id) ?? [], studioLinksByNumber.get(number) ?? []),
        };
      })
      .sort((a, b) => b.number - a.number);
  })().catch(e => {
    cache = null;
    throw e;
  });
  return cache;
}

/**
 * Sammelt alle Links aus erschienenen Folgen sowie aus geplanten Themen/Ideen
 * (Recherche-Notizen), damit keine gesammelte Quelle verloren geht.
 */
export function collectArchiveLinks(
  episodes: ArchiveEpisode[],
  topics: Array<{ id: string; episode_number: number | null; title: string; notes: string | null }> = [],
): CollectedLink[] {
  const out: CollectedLink[] = [];
  const seen = new Set<string>();
  const topicByNumber = new Map<number, { id: string; title: string }>();
  for (const t of topics) {
    if (t.episode_number !== null) topicByNumber.set(t.episode_number, { id: t.id, title: t.title });
  }

  for (const ep of episodes) {
    const matchedTopic = topicByNumber.get(ep.number);
    for (const l of ep.links ?? []) {
      const key = `${ep.number}:${l.url.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        ...l,
        episodeNumber: ep.number,
        topicId: matchedTopic?.id ?? null,
        contextTitle: ep.title,
      });
    }
  }

  const publishedNumbers = new Set(episodes.map(e => e.number));
  for (const t of topics) {
    if (t.episode_number !== null && publishedNumbers.has(t.episode_number)) continue;
    if (!t.notes?.trim()) continue;
    for (const l of parseLinks(t.notes).links) {
      const key = `t:${t.id}:${l.url.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        ...l,
        episodeNumber: t.episode_number,
        topicId: t.id,
        contextTitle: t.title,
      });
    }
  }
  return out;
}

// --- Text-Werkzeuge ----------------------------------------------------------

const STOP = new Set(`
aber alle allem allen aller alles also als am an andere anderen anders auch auf aus bei beim bin bis bist
da dabei dadurch dafür dagegen daher damit dann dar daran darauf darum das dass dein deine dem den denn der
des deshalb dessen dich die dies diese dieser dieses dir doch dort du durch ein eine einem einen einer eines
er es etwas euch euer eure für gegen gewesen hab habe haben hast hat hatte hatten hier hin hinter ich ihm
ihn ihnen ihr ihre im immer in ins ist ja jede jedem jeden jeder jedes jetzt kann kannst kein keine können
könnte machen macht man manche mehr mein meine mich mir mit muss müssen nach nicht nichts noch nun nur ob
oder ohne schon sehr sein seine sich sie sind so solche soll sollte sondern sonst über um und uns unser
unsere unter viel vom von vor war waren warum was weil weiter welche wenn wer werden wie wieder will wir
wird wirst wo wollen würde würden zu zum zur zwar zwischen
also halt mal genau eben eigentlich irgendwie natürlich wirklich einfach gerade ganz quasi sozusagen okay
gut glaube denke sagen gesagt sagt einfach eigentlich vielleicht wahrscheinlich bisschen ganz zwei drei
dinge ding sache sachen leute heute jahr jahre jahren zeit mehr weniger groß große großen neue neuen klar
richtig total echt nämlich jedenfalls trotzdem überhaupt einmal dann wieder schauen gehen geht gibt ganz
tobias patrick folge folgen podcast zukunft relativ willkommen hallo
`.split(/\s+/).filter(Boolean));

export function tokens(text: string): string[] {
  return (text.toLowerCase().match(/[a-zäöüß0-9-]{3,}/g) ?? [])
    .map(t => t.replace(/^-+|-+$/g, ''))
    .filter(t => t.length >= 3 && !STOP.has(t) && !/^\d+$/.test(t));
}

// --- Volltextsuche -------------------------------------------------------------

export interface SearchHit {
  episode: ArchiveEpisode;
  count: number;
  snippets: string[];
  matchedLinks: ArchiveLink[];
}

/**
 * Zerlegt eine Suchanfrage in Wortfolgen ("...") und Einzelwörter.
 * Bindestriche und Schrägstriche trennen: „China-Roboter“ sucht „china“ und „roboter“.
 */
export function parseSearchTerms(query: string): string[] {
  const phrases = [...query.matchAll(/"([^"]+)"/g)].map(m => m[1].trim().toLowerCase()).filter(Boolean);
  const words = query.replace(/"[^"]*"/g, ' ').toLowerCase().split(/[\s\-–—/]+/).filter(w => w.length >= 2);
  return [...new Set([...phrases, ...words])];
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Kurze Begriffe (bis 3 Zeichen, z. B. „RAM“, „PC“, „KI“) zählen nur als ganzes Wort,
 * sonst fände „ram“ auch „Programm“. Längere Begriffe dürfen Wortteil sein („roboter“ → „Roboterhund“).
 */
function termPattern(term: string): RegExp {
  const body = escapeRe(term);
  return term.length <= 3 && /^[\p{L}\p{N}]+$/u.test(term)
    ? new RegExp(`(?<![\\p{L}\\p{N}])${body}(?![\\p{L}\\p{N}])`, 'giu')
    : new RegExp(body, 'giu');
}

/** Stimmen alle Suchbegriffe im Text? */
export function matchesAllTerms(text: string, terms: string[]): boolean {
  return terms.length > 0 && terms.every(t => termPattern(t).test(text));
}

/** Alle Suchwörter müssen vorkommen; "in Anführungszeichen" sucht die genaue Wortfolge. Durchsucht auch angehängte Links. */
export function searchArchive(episodes: ArchiveEpisode[], query: string, maxSnippets = 3): SearchHit[] {
  const terms = parseSearchTerms(query);
  if (terms.length === 0) return [];

  const hits: SearchHit[] = [];
  for (const ep of episodes) {
    const links = ep.links ?? [];
    const linksText = links
      .map(l => [l.title, l.description, l.url].filter(Boolean).join(' — '))
      .join('\n');
    const full = [ep.title, ep.description, linksText, ep.transcript].filter(Boolean).join('\n');
    if (!matchesAllTerms(full, terms)) continue;

    let count = 0;
    const snippets: string[] = [];
    for (const m of full.matchAll(termPattern(terms[0]))) {
      count++;
      if (snippets.length < maxSnippets) {
        const i = m.index ?? 0;
        const s = Math.max(0, i - 90);
        const e = Math.min(full.length, i + m[0].length + 90);
        snippets.push(`${s > 0 ? '…' : ''}${full.slice(s, e).replace(/\s+/g, ' ').trim()}${e < full.length ? '…' : ''}`);
      }
    }
    const matchedLinks = links.filter(l => terms.some(t => termPattern(t).test(`${l.title} ${l.description} ${l.url}`)));
    hits.push({ episode: ep, count, snippets, matchedLinks });
  }
  return hits.sort((a, b) => b.count - a.count || b.episode.number - a.episode.number);
}

// --- Dopplungs-Check -----------------------------------------------------------

export interface Similar {
  episode: ArchiveEpisode;
  score: number;
  shared: string[];
}

/**
 * Vergleicht einen Themenentwurf mit allen Folgen (Titel zählt dreifach,
 * angehängte Links anderthalbfach, dann Beschreibung und Transkript).
 * TF-IDF mit Kosinus-Ähnlichkeit; Werte 0–1.
 */
export function similarEpisodes(text: string, episodes: ArchiveEpisode[], k = 3, minScore = 0.08): Similar[] {
  const q = tokens(text);
  if (q.length === 0 || episodes.length === 0) return [];
  const docs = episodes.map(e => {
    const tf = new Map<string, number>();
    const add = (s: string, w: number) => { for (const t of tokens(s)) tf.set(t, (tf.get(t) ?? 0) + w); };
    add(e.title, 3);
    for (const l of e.links ?? []) add(linkSearchText(l), 1.5);
    add(e.description, 1);
    add(e.transcript, 0.2);
    return tf;
  });
  const df = new Map<string, number>();
  for (const d of docs) for (const t of d.keys()) df.set(t, (df.get(t) ?? 0) + 1);
  const idf = (t: string) => Math.log((episodes.length + 1) / ((df.get(t) ?? 0) + 1)) + 1;

  const qtf = new Map<string, number>();
  for (const t of q) qtf.set(t, (qtf.get(t) ?? 0) + 1);
  const qv = new Map([...qtf].map(([t, f]) => [t, f * idf(t)]));
  const qn = Math.sqrt([...qv.values()].reduce((s, v) => s + v * v, 0));

  return docs
    .map((d, i) => {
      let dot = 0;
      let dn = 0;
      const shared: [string, number][] = [];
      for (const [t, f] of d) {
        const w = Math.log(1 + f) * idf(t);
        dn += w * w;
        const qw = qv.get(t);
        if (qw) { dot += qw * w; shared.push([t, qw * w]); }
      }
      const score = dn && qn ? dot / (Math.sqrt(dn) * qn) : 0;
      return { episode: episodes[i], score, shared: shared.sort((a, b) => b[1] - a[1]).slice(0, 5).map(s => s[0]) };
    })
    .filter(s => s.score >= minScore)
    .sort((a, b) => b.score - a.score)
    .slice(0, k);
}

// --- Für den Themenfinder ------------------------------------------------------

export interface FrequentTerm {
  term: string;
  /** Originalschreibweise aus dem Transkript, z. B. „KI-Agenten“ oder „Rechenzentren“ */
  label?: string;
  episodes: number[];
}

/**
 * Allgemeine Meta- und Alltagssubstantive, die in fast jedem Gespräch fallen,
 * aber kein eigenständiges Folgenthema darstellen.
 */
const GENERIC_NOUNS = new Set(`
arbeit arbeiten firma firmen stunde stunden minute minuten sekunde sekunden woche wochen monat monate
richtung prinzip prozent euro dollar milliarde milliarden million millionen meter kilometer
aufgabe aufgaben entscheidung entscheidungen unterschied unterschiede situation situationen
erfahrung erfahrungen person personen freund freunde kollege kollegen mitarbeiter kunde kunden
produkt produkte anbieter unternehmen geschäft markt branche bereich bereichen
anfrage anfragen rechnung programm programme system systeme plattform plattformen media server
software produktion prozess prozesse service tools tool modell modelle model models language
thema themen beispiel beispiele frage fragen antwort antworten meinung aussage
mensch menschen menschheit leute gesellschaft welt land länder deutschland europa amerika amerikaner staat
seite seiten punkt punkte stelle stellen moment anfang ende endeffekt grund gründe mittel sinn
fall fälle weise form arten blick schritt schritte teil teile gruppe gruppen namen name schaden
chance chancen risiko risiken problem probleme lösung lösungen vorteil vorteile nachteil nachteile
grundlage ordnung vorstellung gedanke gedanken muster mehrwert qualität geschwindigkeit
kosten preis preise zugang zuhören weiterentwicklung entwicklung zukunft vergangenheit gegenwart
ganzen gleiche neues sommer winter herbst frühling körper straße licht hammer artikel brief video videos
regel regeln partner studie studien bericht zahlen daten technik technologie technologien
`.split(/\s+/).filter(Boolean));

function nounStem(word: string): string {
  return word
    .toLowerCase()
    .replace(/ä/g, 'a')
    .replace(/ö/g, 'o')
    .replace(/ü/g, 'u')
    .replace(/(innen|ungen|ern|en|er|es|em|e|n|s)$/, '');
}

/**
 * Echte Substantive und Fachbegriffe, die in mehreren Transkripten (oder Links)
 * intensiv besprochen wurden, aber in keinem Folgentitel vorkommen:
 * Kandidaten für Seitenthemen ohne eigene Folge – ohne Verben und Füllwörter.
 */
export function frequentTermsWithoutEpisode(episodes: ArchiveEpisode[], k = 20, minEpisodes = 3): FrequentTerm[] {
  const titleWords = episodes.flatMap(e => e.title.toLowerCase().match(/[a-zäöüß0-9]{4,}/g) ?? []);
  const inTitles = new Set([...episodes.flatMap(e => tokens(e.title)), ...titleWords]);
  const titleStems = new Set(titleWords.map(nounStem).filter(s => s.length >= 4));

  const stats = new Map<string, { cap: number; all: number; label: string; perEp: Map<number, number> }>();

  for (const e of episodes) {
    const linkWords = (e.links ?? []).map(l => `${l.title} ${l.description}`).join(' ');
    const source = `${e.transcript}\n${linkWords}`;
    for (const m of source.matchAll(/(?:[0-9]+)?[A-Za-zÄÖÜäöüß][A-Za-zÄÖÜäöüß0-9-]{3,}/g)) {
      const raw = m[0].replace(/^-+|-+$/g, '');
      if (raw.length < 5 || /^\d+$/.test(raw)) continue;
      const low = raw.toLowerCase();
      if (STOP.has(low) || GENERIC_NOUNS.has(low) || inTitles.has(low)) continue;
      const parts = low.split('-').filter(p => p.length >= 3);
      if (parts.length === 0) continue;
      if (parts.every(p => inTitles.has(p) || STOP.has(p) || GENERIC_NOUNS.has(p))) continue;
      if (parts.length === 1 && titleStems.has(nounStem(low))) continue;

      let st = stats.get(low);
      if (!st) {
        st = { cap: 0, all: 0, label: raw, perEp: new Map() };
        stats.set(low, st);
      }
      st.all++;
      const firstLetter = raw.match(/[A-Za-zÄÖÜäöüß]/)?.[0] ?? '';
      if (/^[A-ZÄÖÜ]$/.test(firstLetter)) {
        st.cap++;
        const labelLetter = st.label.match(/[A-Za-zÄÖÜäöüß]/)?.[0] ?? '';
        if (!/^[A-ZÄÖÜ]$/.test(labelLetter)) st.label = raw;
      }
      st.perEp.set(e.number, (st.perEp.get(e.number) ?? 0) + 1);
    }
  }

  const withTranscript = episodes.filter(e => e.transcript.trim()).length;
  const largeArchive = withTranscript >= 10;
  // Bei 30+ Folgen höchstens ~30 % der Folgen (max. 9): echte Nischenthemen statt Dauerwörter
  const maxEpisodes = largeArchive
    ? Math.max(minEpisodes, Math.min(9, Math.floor(withTranscript * 0.3)))
    : Math.max(minEpisodes, Math.ceil(withTranscript * 0.75));

  return [...stats.entries()]
    .filter(([, st]) => {
      const epCount = st.perEp.size;
      if (epCount < minEpisodes || epCount > maxEpisodes) return false;
      // Im Deutschen werden Substantive/Eigennamen fast immer großgeschrieben, Verben/Adverbien klein
      if (st.cap / st.all < 0.6) return false;
      if (largeArchive) {
        // Mindestens in 2 verschiedenen Folgen mehrfach erwähnt -> filtert Einzelfolgen-Hauptthemen aus
        const multiMentionEps = [...st.perEp.values()].filter(c => c >= 2).length;
        if (multiMentionEps < 2) return false;
      }
      return true;
    })
    .map(([term, st]) => {
      const epList = [...st.perEp.keys()].sort((a, b) => a - b);
      // Deckel pro Folge (max. 4), damit kein einzelner Ausreißer dominiert
      const cappedMentions = [...st.perEp.values()].reduce((sum, c) => sum + Math.min(c, 4), 0);
      const score = (cappedMentions / epList.length) * Math.log2(epList.length + 1);
      return { term, label: st.label, episodes: epList, score };
    })
    .sort((a, b) => b.score - a.score || b.episodes.length - a.episodes.length || a.term.localeCompare(b.term))
    .slice(0, k)
    .map(({ term, label, episodes: eps }) => ({ term, label, episodes: eps }));
}
