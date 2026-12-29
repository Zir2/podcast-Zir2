import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { episodeDescription, episodeTitle } from '../shared/seo.ts';
import { renderPage } from '../server/pageMeta.ts';

describe('SEO-Angaben', () => {
  it('kuerzt den Folgentitel und nennt die Nummer nur einmal', () => {
    const title = episodeTitle('#34 Wer wird zuerst ersetzt? Der große KI-Job-Check 2026 von Kassierer bis Hedgefonds-Manager', 34);
    expect(title).toMatch(/^Wer wird zuerst ersetzt\?.*… \| Folge 34$/);
    expect(title.length).toBeLessThanOrEqual(60);
    expect(title).not.toContain('#34');
  });

  it('laesst die Begruessung weg und bleibt bei hoechstens 155 Zeichen', () => {
    const text = episodeDescription(`Hey, hey, hey! Willkommen zurück bei Zukunft ist relativ. ${'Heute geht es um viel. '.repeat(20)}`);
    expect(text.startsWith('Heute')).toBe(true);
    expect(text.length).toBeLessThanOrEqual(155);
  });

  it('ersetzt den Block in index.html, ohne etwas zu verdoppeln', () => {
    const html = renderPage(readFileSync('index.html', 'utf8'), {
      status: 200,
      path: '/episode/1',
      title: 'Preis $& <script>',
      description: 'Sagt "Hallo"',
      type: 'article',
    });
    expect(html.match(/name="description"/g)).toHaveLength(1);
    expect(html.match(/property="og:image"/g)).toHaveLength(1);
    expect(html).toContain('<title>Preis $&amp; &lt;script&gt;</title>');
    expect(html).toContain('content="Sagt &quot;Hallo&quot;"');
    expect(html).toContain('href="https://www.zukunft-ist-relativ.de/episode/1"');
  });
});
