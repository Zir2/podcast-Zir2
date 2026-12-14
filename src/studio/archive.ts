import { supabase } from '../lib/supabase';

/**
 * Archiv der erschienenen Folgen mit Transkript, für Volltextsuche,
 * Dopplungs-Check und Themenfinder. Episoden und Transkripte sind öffentlich
 * lesbar (wie auf der Webseite); gesucht wird im Browser. Bei gut 30 Folgen
 * ist das schnell genug und braucht keine eigene Datenbankfunktion.
 */
export interface ArchiveEpisode {
  id: string;
  number: number;
  title: string;
  description: string;
  date: string;
  transcript: string;
}

let cache: Promise<ArchiveEpisode[]> | null = null;

export function loadArchive(): Promise<ArchiveEpisode[]> {
  cache ??= (async () => {
    const [eps, trs] = await Promise.all([
      supabase.from('episodes').select('id, episode, title, description, published_date').eq('is_preview', false),
      supabase.from('episode_transcriptions').select('episode_id, transcription_text'),
    ]);
    if (eps.error) throw eps.error;
    if (trs.error) throw trs.error;
    const byEpisode = new Map((trs.data ?? []).map(t => [t.episode_id as string, (t.transcription_text as string) ?? '']));
    return (eps.data ?? [])
      .map(e => ({
        id: e.id as string,
        number: e.episode as number,
        title: (e.title as string) ?? '',
        description: (e.description as string) ?? '',
        date: String(e.published_date ?? '').slice(0, 10),
        transcript: byEpisode.get(e.id as string) ?? '',
      }))
      .sort((a, b) => b.number - a.number);
  })().catch(e => {
    cache = null;
    throw e;
  });
  return cache;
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
}

/** Alle Suchwörter müssen vorkommen; "in Anführungszeichen" sucht die genaue Wortfolge. */
export function searchArchive(episodes: ArchiveEpisode[], query: string, maxSnippets = 3): SearchHit[] {
  const phrases = [...query.matchAll(/"([^"]+)"/g)].map(m => m[1].trim().toLowerCase()).filter(Boolean);
  const words = query.replace(/"[^"]*"/g, ' ').toLowerCase().split(/\s+/).filter(w => w.length >= 2);
  const terms = [...phrases, ...words];
  if (terms.length === 0) return [];

  const hits: SearchHit[] = [];
  for (const ep of episodes) {
    const full = `${ep.title}\n${ep.description}\n${ep.transcript}`;
    const lower = full.toLowerCase();
    if (!terms.every(t => lower.includes(t))) continue;
    let count = 0;
    const snippets: string[] = [];
    const first = terms[0];
    for (let i = lower.indexOf(first); i >= 0; i = lower.indexOf(first, i + first.length)) {
      count++;
      if (snippets.length < maxSnippets) {
        const s = Math.max(0, i - 90);
        const e = Math.min(full.length, i + first.length + 90);
        snippets.push(`${s > 0 ? '…' : ''}${full.slice(s, e).replace(/\s+/g, ' ').trim()}${e < full.length ? '…' : ''}`);
      }
    }
    hits.push({ episode: ep, count, snippets });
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
 * dann Beschreibung und Transkript). TF-IDF mit Kosinus-Ähnlichkeit; Werte 0–1.
 */
export function similarEpisodes(text: string, episodes: ArchiveEpisode[], k = 3, minScore = 0.08): Similar[] {
  const q = tokens(text);
  if (q.length === 0 || episodes.length === 0) return [];
  const docs = episodes.map(e => {
    const tf = new Map<string, number>();
    const add = (s: string, w: number) => { for (const t of tokens(s)) tf.set(t, (tf.get(t) ?? 0) + w); };
    add(e.title, 3);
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
  episodes: number[];
}

/**
 * Begriffe, die in vielen Transkripten vorkommen, aber in keinem Folgentitel:
 * Kandidaten für Themen, die oft gestreift wurden, aber nie eine eigene Folge hatten.
 */
export function frequentTermsWithoutEpisode(episodes: ArchiveEpisode[], k = 30, minEpisodes = 3): FrequentTerm[] {
  const inTitles = new Set(episodes.flatMap(e => tokens(e.title)));
  const where = new Map<string, Set<number>>();
  for (const e of episodes) {
    for (const t of new Set(tokens(e.transcript).filter(t => t.length >= 5))) {
      if (inTitles.has(t)) continue;
      if (!where.has(t)) where.set(t, new Set());
      where.get(t)!.add(e.number);
    }
  }
  const withTranscript = episodes.filter(e => e.transcript.trim()).length;
  return [...where]
    // in fast jeder Folge = Füllwort, nicht Thema
    .filter(([, s]) => s.size >= minEpisodes && s.size <= Math.max(minEpisodes, withTranscript * 0.7))
    .map(([term, s]) => ({ term, episodes: [...s].sort((a, b) => a - b) }))
    .sort((a, b) => b.episodes.length - a.episodes.length || a.term.localeCompare(b.term))
    .slice(0, k);
}
