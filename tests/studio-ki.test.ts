import { describe, expect, it } from 'vitest';
import { migrationPart } from './migrationPart';
import { buildOpenRouterBody, limitError, parseOpenRouterResponse } from '../shared/studioAiCore';
import { localPromptText, parsePackageResult, renderTemplate, topicVars } from '../src/studio/ai';
import { readFileSync } from 'fs';

describe('OpenRouter-Anfrage', () => {
  it('setzt System-Prompt, Auftrag und nur bei Bedarf die Websuche', () => {
    const b = buildOpenRouterBody({ model: 'a/b', systemPrompt: 'Regeln', prompt: 'Tu das', webSearch: false });
    expect(b).toEqual({ model: 'a/b', messages: [{ role: 'system', content: 'Regeln' }, { role: 'user', content: 'Tu das' }] });
    const w = buildOpenRouterBody({ model: 'a/b', systemPrompt: '', prompt: 'x', webSearch: true });
    expect(w.plugins).toEqual([{ id: 'web' }]);
    expect((w.messages as unknown[]).length).toBe(1);
  });

  it('liest Text, Kosten, Tokens und nur http(s)-Quellen', () => {
    const r = parseOpenRouterResponse({
      choices: [{ message: { content: '{"leitfaden":"x"}', annotations: [
        { type: 'url_citation', url_citation: { url: 'https://a.de/x', title: 'A' } },
        { type: 'url_citation', url_citation: { url: 'https://a.de/x', title: 'doppelt' } },
        { type: 'url_citation', url_citation: { url: 'javascript:alert(1)', title: 'böse' } },
      ] } }],
      usage: { prompt_tokens: 100, completion_tokens: 50, cost: 0.0123 },
    });
    expect(r).toEqual({ text: '{"leitfaden":"x"}', costUsd: 0.0123, tokensIn: 100, tokensOut: 50, citations: [{ url: 'https://a.de/x', title: 'A' }] });
  });

  it('meldet Fehler und leere Antworten', () => {
    expect(() => parseOpenRouterResponse({ error: { message: 'No credits' } })).toThrow('No credits');
    expect(() => parseOpenRouterResponse({ choices: [{ message: { content: '' } }] })).toThrow('leere Antwort');
  });

  it('stoppt beim Monatslimit', () => {
    expect(limitError(2, 10)).toBeNull();
    expect(limitError(10, 10)).toContain('Monatslimit erreicht');
    expect(limitError(0, 0)).toContain('ausgeschaltet');
  });
});

describe('Vorlagen und Paket-Ergebnis', () => {
  it('ersetzt Platzhalter, unbekannte werden leer', () => {
    expect(renderTemplate('A {{titel}} B {{ nummer }} C {{gibtsnicht}}', { titel: 'T', nummer: '#1 ' })).toBe('A T B #1  C ');
  });

  it('die Vorlage aus der Migration nutzt nur bekannte Platzhalter', () => {
    const sql = migrationPart('20261214130000_studio_stufe2_ki_paket.sql');
    const used = new Set([...sql.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map(m => m[1]));
    const known = Object.keys(topicVars({ episode_number: 1, title: 't', summary: null, notes: null, recording_date: null }, [], ''));
    for (const k of used) expect(known).toContain(k);
  });

  it('liest JSON auch mit Code-Block und Text drumherum', () => {
    const text = 'Hier ist das Paket:\n```json\n{"leitfaden":"# Leitfaden","fakten":[' +
      '{"aussage":"42 % nutzen TikTok","quelle":"Studie X","url":"https://x.de","datum":"2026-03-01"},' +
      '{"aussage":"ohne Link","quelle":"","url":"javascript:alert(1)","datum":"März 2026"},' +
      '{"aussage":"  ","quelle":"leer"}]}\n```\nViel Spaß!';
    const p = parsePackageResult(text);
    expect(p.guide).toBe('# Leitfaden');
    expect(p.facts).toEqual([
      { claim: '42 % nutzen TikTok', source_title: 'Studie X', source_url: 'https://x.de', source_date: '2026-03-01' },
      { claim: 'ohne Link', source_title: null, source_url: null, source_date: null },
    ]);
  });

  it('übernimmt reinen Text als Leitfaden, wenn kein JSON kommt', () => {
    expect(parsePackageResult('  Einfach ein Leitfaden {ohne json  ')).toEqual({ guide: 'Einfach ein Leitfaden {ohne json', facts: [] });
  });

  it('baut den Text für den lokalen Modus', () => {
    expect(localPromptText('Regeln', 'Auftrag')).toBe('Regeln\n\n---\n\nAuftrag');
    expect(localPromptText('', 'Auftrag')).toBe('Auftrag');
  });
});

describe('Sparsamer Prompt', () => {
  const archive = [
    { episode_number: 31, title: 'Buchrücken ab, Scanner an – Wie KI-Konzerne unser Weltwissen schreddern', summary: 'Bücher als Trainingsdaten: Urheberrechtsbruch?' },
    { episode_number: 5, title: 'Kreativität oder Kopie? Wenn die KI zur Muse wird!', summary: 'Generatoren und das Urheberrecht' },
    { episode_number: 4, title: 'Dein Job gehört dem Bot!', summary: 'Jobverlust durch KI' },
  ];
  it('lässt die Folge selbst weg, passende mit Beschreibung, Rest nur Titel', async () => {
    const { compactArchive } = await import('../src/studio/ai');
    const out = compactArchive({ ...archive[0], notes: null }, archive);
    expect(out).not.toContain('#31');
    expect(out).toContain('Passend zum Thema:\n- #5 Kreativität oder Kopie? Wenn die KI zur Muse wird! – Generatoren und das Urheberrecht');
    expect(out).toContain('Weitere Folgen (nur Titel): #4 Dein Job gehört dem Bot!');
    expect(out).not.toContain('Jobverlust');
  });
  it('kürzt Titel und entfernt den Entwurfs-Hinweis im Stimmprofil', async () => {
    const { shortTitle, compactVoice } = await import('../src/studio/ai');
    expect(shortTitle('Das Chip-Dilemma – Warum Europa leer ausgeht!')).toBe('Das Chip-Dilemma');
    expect(compactVoice('Entwurf, bitte ergänzen.\n\nMerkmale:\n- locker')).toBe('Merkmale:\n- locker');
    expect(compactVoice('')).toBe('–');
  });
});

describe('Leitfaden zum Mitnehmen', () => {
  const topic = { episode_number: 33, title: 'Der Algorithmus erzieht dich', recording_date: '2027-01-05' };
  const facts = [
    { claim: 'TikTok hat über 1 Mrd. Nutzer', source_title: 'TikTok', source_url: 'https://newsroom.tiktok.com', source_date: '2021-09-27', status: 'geprueft' as const },
    { claim: 'Falsche Zahl', source_title: null, source_url: null, source_date: null, status: 'falsch' as const },
  ];
  it('Textdatei mit Leitfaden und brauchbaren Fakten', async () => {
    const { guideToText, guideFileName } = await import('../src/studio/guideExport');
    const txt = guideToText(topic, '## Einstieg\n- Frage', facts);
    expect(txt).toContain('#33 Der Algorithmus erzieht dich\nAufnahme: 05.01.2027');
    expect(txt).toContain('- TikTok hat über 1 Mrd. Nutzer (TikTok, 27.09.2021)');
    expect(txt).not.toContain('Falsche Zahl');
    expect(guideFileName(topic)).toBe('leitfaden-33-der-algorithmus-erzieht-dich.txt');
  });
  it('Druckansicht maskiert eingeschleustes HTML', async () => {
    const { guideToHtml } = await import('../src/studio/guideExport');
    const html = guideToHtml({ ...topic, title: '<img src=x onerror=alert(1)>' }, '# Titel\n- **fett** <script>x</script>', facts);
    expect(html).not.toContain('<script>x');
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('<h2>Titel</h2>');
    expect(html).toContain('<li><strong>fett</strong> &lt;script&gt;');
  });
});

describe('Quellen-Links', () => {
  it('ergänzt https:// bei www-Links aus der KI-Antwort, verwirft javascript:', async () => {
    const { parsePackageResult } = await import('../src/studio/ai');
    const r = parsePackageResult(JSON.stringify({ leitfaden: 'x', fakten: [
      { aussage: 'A', quelle: 'Q', url: 'www.test.de/studie', datum: '' },
      { aussage: 'B', quelle: 'Q', url: 'javascript:alert(1)', datum: '' },
    ] }));
    expect(r.facts.map(f => f.source_url)).toEqual(['https://www.test.de/studie', null]);
  });
});

describe('Fakten ohne Link', () => {
  it('werden in Datei und Druck als „nicht belegt“ markiert', async () => {
    const { guideToText, guideToHtml } = await import('../src/studio/guideExport');
    const t = { episode_number: 1, title: 'T', recording_date: null };
    const f = [{ claim: 'Ohne Link', source_title: 'Q', source_url: null, source_date: null, status: 'geprueft' as const }];
    expect(guideToText(t, 'x', f)).toContain('- Ohne Link (Q) [nicht belegt]');
    expect(guideToHtml(t, 'x', f)).toContain('[nicht belegt]');
  });
});
