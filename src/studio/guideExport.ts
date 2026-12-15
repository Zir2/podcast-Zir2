import type { StudioTopic } from './types';
import { FACT_STATUS_LABELS, type StudioFact } from './ai';

/**
 * Gesprächsleitfaden zum Mitnehmen: als Textdatei (z. B. aufs Handy) oder als
 * Druckansicht (Drucken oder „Als PDF speichern“). Reine Funktionen, getestet.
 */

type GuideTopic = Pick<StudioTopic, 'episode_number' | 'title' | 'recording_date'>;
type GuideFact = Pick<StudioFact, 'claim' | 'source_title' | 'source_url' | 'source_date' | 'status'>;

const heading = (t: GuideTopic) => `${t.episode_number !== null ? `#${t.episode_number} ` : ''}${t.title}`;
const date = (d: string | null) => (d ? d.split('-').reverse().join('.') : null);

export function guideFileName(t: GuideTopic): string {
  const slug = t.title
    .toLowerCase()
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50);
  return `leitfaden-${t.episode_number !== null ? `${String(t.episode_number).padStart(2, '0')}-` : ''}${slug || 'folge'}.txt`;
}

/** Nur Fakten, die nicht als falsch markiert sind. */
const usable = (facts: GuideFact[]) => facts.filter(f => f.status !== 'falsch');

function factLine(f: GuideFact): string {
  const src = [f.source_title, date(f.source_date)].filter(Boolean).join(', ');
  const mark = `${f.status === 'ungeprueft' ? ' [ungeprüft]' : ''}${f.source_url ? '' : ' [nicht belegt]'}`;
  return `- ${f.claim}${src ? ` (${src})` : ''}${mark}${f.source_url ? `\n  ${f.source_url}` : ''}`;
}

export function guideToText(t: GuideTopic, guide: string, facts: GuideFact[]): string {
  const parts = [heading(t)];
  if (t.recording_date) parts.push(`Aufnahme: ${date(t.recording_date)}`);
  parts.push('', 'GESPRÄCHSLEITFADEN', '', guide.trim() || '(noch leer)');
  const f = usable(facts);
  if (f.length) parts.push('', 'ZAHLEN UND FAKTEN', '', ...f.map(factLine));
  return parts.join('\n') + '\n';
}

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** Einfaches Markdown (Überschriften, Listen, **fett**) als HTML. Alles wird vorher maskiert. */
export function markdownToHtml(md: string): string {
  const out: string[] = [];
  let list = false;
  const inline = (s: string) => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  for (const raw of md.split(/\r?\n/)) {
    const line = raw.trimEnd();
    const li = line.match(/^\s*(?:[-*]|\d+[.)])\s+(.*)$/);
    if (li) {
      if (!list) { out.push('<ul>'); list = true; }
      out.push(`<li>${inline(li[1])}</li>`);
      continue;
    }
    if (list) { out.push('</ul>'); list = false; }
    const h = line.match(/^(#{1,4})\s+(.*)$/);
    if (h) out.push(`<h${h[1].length + 1}>${inline(h[2])}</h${h[1].length + 1}>`);
    else if (line.trim()) out.push(`<p>${inline(line)}</p>`);
  }
  if (list) out.push('</ul>');
  return out.join('\n');
}

export function guideToHtml(t: GuideTopic, guide: string, facts: GuideFact[]): string {
  const f = usable(facts);
  const factsHtml = f.length
    ? `<h2>Zahlen und Fakten</h2><ul>${f.map(x => {
        const src = [x.source_title, date(x.source_date)].filter(Boolean).join(', ');
        const link = x.source_url && /^https?:\/\//i.test(x.source_url) ? ` <span class="url">${esc(x.source_url)}</span>` : '';
        return `<li>${esc(x.claim)}${src ? ` <em>(${esc(src)})</em>` : ''}${x.status === 'ungeprueft' ? ' <strong>[ungeprüft]</strong>' : ''}${x.source_url ? '' : ' <strong>[nicht belegt]</strong>'}${link}</li>`;
      }).join('')}</ul>`
    : '';
  return `<!doctype html><html lang="de"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(heading(t))} – Leitfaden</title>
<style>
body{font-family:system-ui,-apple-system,Segoe UI,sans-serif;max-width:44rem;margin:1.5rem auto;padding:0 1rem;line-height:1.5;color:#111;font-size:12pt}
h1{font-size:1.4rem;margin:0 0 .2rem}h2{font-size:1.15rem;margin:1.4rem 0 .4rem}h3,h4,h5{font-size:1rem;margin:1rem 0 .3rem}
.meta{color:#555;margin:0 0 1rem}ul{padding-left:1.2rem}li{margin:.25rem 0}.url{display:block;color:#555;font-size:.85em;word-break:break-all}
@media print{body{margin:0}}
</style></head><body>
<h1>${esc(heading(t))}</h1>
${t.recording_date ? `<p class="meta">Aufnahme: ${esc(date(t.recording_date) ?? '')}</p>` : ''}
${markdownToHtml(guide.trim() || '(noch leer)')}
${factsHtml}
</body></html>`;
}

/** Öffnet die Druckansicht in einem neuen Fenster; dort „Drucken“ oder „Als PDF speichern“. */
export function printGuide(t: GuideTopic, guide: string, facts: GuideFact[]): boolean {
  const w = window.open('', '_blank');
  if (!w) return false;
  w.document.open();
  w.document.write(guideToHtml(t, guide, facts));
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 300);
  return true;
}

export { FACT_STATUS_LABELS };
