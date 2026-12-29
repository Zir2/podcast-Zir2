import { describe, expect, it } from 'vitest';
import { parseRSSFeed } from '../server/rssSync.ts';

const feed = (html: string) =>
  `<item><guid>1</guid><title>T</title><enclosure url="https://example.invalid/a.mp3"/>` +
  `<description><![CDATA[${html}]]></description></item>`;

describe('Beschreibung aus dem RSS-Feed', () => {
  it('behält Absätze und Aufzählungen als Zeilenumbrüche', () => {
    const [episode] = parseRSSFeed(
      feed(
        '<p>Erster <em>Absatz</em>.</p>\n<p><strong>Wir diskutieren:</strong></p>' +
          '<ul><li><p><strong>Eins:</strong> A &amp; B</p></li><li><p>Zwei</p></li></ul><p>Ende<br />Tschüss</p>'
      )
    );
    expect(episode.description).toBe('Erster Absatz.\n\nWir diskutieren:\n\n• Eins: A & B\n• Zwei\n\nEnde\nTschüss');
  });
});
