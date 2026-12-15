import { describe, expect, it } from 'vitest';
import { parseLinks } from '../src/lib/linkParser';

describe('parseLinks', () => {
  it('erkennt reine URLs und nimmt die Domain als Titel', () => {
    const { links } = parseLinks('https://www.example.com/a\nhttp://test.de');
    expect(links).toEqual([
      { title: 'example.com', url: 'https://www.example.com/a', description: '' },
      { title: 'test.de', url: 'http://test.de', description: '' },
    ]);
  });

  it('trennt Titel, URL und Beschreibung', () => {
    const { links } = parseLinks('Studie zu KI | https://a.de/x - Kurzfassung\nTitel: https://b.de.');
    expect(links[0]).toEqual({ title: 'Studie zu KI', url: 'https://a.de/x', description: 'Kurzfassung' });
    expect(links[1]).toEqual({ title: 'Titel', url: 'https://b.de', description: '' });
  });

  it('überspringt Zeilen ohne URL, leere Zeilen und doppelte URLs', () => {
    const { links, skipped } = parseLinks('\nnur Text\nhttps://a.de\n  \nhttps://a.de');
    expect(links).toHaveLength(1);
    expect(skipped).toEqual(['nur Text']);
  });
});
