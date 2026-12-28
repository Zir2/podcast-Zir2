import { repo } from './repo';

/**
 * Tageswerte aus dem CSV-Export von Spotify for Creators („Performance insgesamt“).
 * Achtung: Der Export gilt für den ganzen Podcast, nicht pro Folge.
 */
export interface DailyStat {
  day: string; // YYYY-MM-DD
  plays: number;
  plays_spotify: number | null;
  downloads_other: number | null;
  listeners: number | null;
  suspicious: boolean;
}

/** Zerlegt eine CSV-Zeile mit Komma oder Semikolon, Anführungszeichen erlaubt. */
function splitCsvLine(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      if (quoted && line[i + 1] === '"') { cur += '"'; i++; } else quoted = !quoted;
    } else if (c === sep && !quoted) { out.push(cur); cur = ''; } else cur += c;
  }
  out.push(cur);
  return out.map(x => x.trim());
}

const num = (s: string | undefined): number | null => {
  if (s === undefined || s.trim() === '') return null;
  const n = Number(s.replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
};

function isoDay(s: string): string | null {
  let m = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? s : null;
}

/** Liest den Export; erkennt die Spalten am Namen (deutsch, mit englischem Ersatz). */
export function parseSpotifyCsv(text: string, releaseDays: string[] = []): DailyStat[] {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim());
  if (lines.length < 2) throw new Error('Die Datei enthält keine Daten.');
  const sep = (lines[0].match(/;/g)?.length ?? 0) > (lines[0].match(/,/g)?.length ?? 0) ? ';' : ',';
  const head = splitCsvLine(lines[0], sep).map(h => h.toLowerCase());
  const col = (...names: string[]) => head.findIndex(h => names.some(n => h.startsWith(n)));
  const iDay = col('datum', 'date');
  const iPlays = col('wiedergaben und downloads', 'streams and downloads', 'plays');
  if (iDay < 0 || iPlays < 0) {
    throw new Error('Spalten „Datum“ und „Wiedergaben und Downloads“ nicht gefunden. Ist das der Export „Performance insgesamt“?');
  }
  const iSpotify = col('wiedergaben (auf spotify)', 'streams (spotify)');
  const iOther = col('downloads (alle anderen', 'downloads (all other');
  const iListeners = col('hörer', 'listeners');

  const rows: DailyStat[] = [];
  for (const line of lines.slice(1)) {
    const c = splitCsvLine(line, sep);
    const day = isoDay(c[iDay] ?? '');
    const plays = num(c[iPlays]);
    if (!day || plays === null) continue;
    rows.push({
      day, plays,
      plays_spotify: iSpotify >= 0 ? num(c[iSpotify]) : null,
      downloads_other: iOther >= 0 ? num(c[iOther]) : null,
      listeners: iListeners >= 0 ? num(c[iListeners]) : null,
      suspicious: false,
    });
  }
  if (rows.length === 0) throw new Error('Keine gültigen Zeilen gefunden.');
  return markSuspicious(rows.sort((a, b) => a.day.localeCompare(b.day)), releaseDays);
}

/**
 * Markiert auffällige Ausschläge (möglicher Bot-Verkehr): ein Tag mit mindestens dem
 * Vierfachen des Medians der 28 Tage davor und mindestens 20 Abrufen. Die erste Woche nach
 * dem Erscheinen einer Folge zählt nie als auffällig: dort sind viele Abrufe normal.
 */
export function markSuspicious(rows: DailyStat[], releaseDays: string[] = []): DailyStat[] {
  const release = new Set<string>();
  for (const d of releaseDays) {
    for (let k = 0; k < 7; k++) {
      const x = new Date(`${d}T00:00:00Z`);
      x.setUTCDate(x.getUTCDate() + k);
      release.add(x.toISOString().slice(0, 10));
    }
  }
  return rows.map((r, i) => {
    const prev = rows.slice(Math.max(0, i - 28), i).map(x => x.plays).sort((a, b) => a - b);
    if (prev.length < 7 || release.has(r.day)) return { ...r, suspicious: false };
    const median = prev[Math.floor(prev.length / 2)];
    return { ...r, suspicious: r.plays >= 20 && r.plays >= Math.max(1, median) * 4 };
  });
}

export const loadDailyStats = () => repo.list<DailyStat & { id: string }>('studio_stats_daily', { order: 'day' });

export async function importDailyStats(rows: DailyStat[]) {
  const now = new Date().toISOString();
  for (let i = 0; i < rows.length; i += 500) {
    await repo.upsertMany('studio_stats_daily', rows.slice(i, i + 500).map(r => ({ ...r, imported_at: now })), 'day');
  }
}
