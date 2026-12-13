import { describe, expect, it } from 'vitest';
import { escapeHtml, jsonLd, renderEpisode, toParagraphs } from '../scripts/prerender';

const template = `<!doctype html><html><head><title>Alt</title>
<meta name="description" content="alt" /><meta property="og:url" content="alt" /></head>
<body><div id="root"></div><script type="module" src="/assets/app.js"></script></body></html>`;

const ep = {
  id: 'a', episode: 32, title: 'Chips <b>', description: 'Taiwan baut. Europa nicht.',
  published_date: '2026-10-14', duration_minutes: 35, audio_url: null, cover_image: null, episode_url: null,
};

describe('Prerender', () => {
  it('maskiert HTML', () => expect(escapeHtml('<a href="x">')).toBe('&lt;a href=&quot;x&quot;&gt;'));
  it('verhindert </script> in strukturierten Daten', () => expect(jsonLd({ t: '</script>' })).not.toContain('</script>'));
  it('teilt Text in Absätze', () => expect(toParagraphs('a. b. c. d. e. f.', 5)).toHaveLength(2));
  it('schreibt Titel, Canonical, Transkript und behält die App', () => {
    const html = renderEpisode(template, ep, 'Hallo </script><script>alert(1)</script>');
    expect(html).toContain('<title>#32 Chips &lt;b&gt; – Zukunft ist relativ</title>');
    expect(html).toContain('<link rel="canonical" href="https://www.zukunft-ist-relativ.de/episode/32" />');
    expect(html).not.toContain('<script>alert(1)');
    expect(html).toContain('src="/assets/app.js"');
  });
});
