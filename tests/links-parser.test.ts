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

describe('Adressen ergänzen', () => {
  it('ergänzt https:// bei www und Domainnamen', async () => {
    const { normalizeUrl } = await import('../src/lib/linkParser');
    expect(normalizeUrl('www.test.de')).toBe('https://www.test.de');
    expect(normalizeUrl(' test.de/seite?x=1 ')).toBe('https://test.de/seite?x=1');
    expect(normalizeUrl('http://alt.de')).toBe('http://alt.de');
    expect(normalizeUrl('javascript:alert(1)')).toBeNull();
    expect(normalizeUrl('nur text')).toBeNull();
    expect(normalizeUrl('localhost')).toBeNull();
  });
  it('erkennt www-Adressen auch beim Einfügen mehrerer Links', async () => {
    const { parseLinks } = await import('../src/lib/linkParser');
    const { links } = parseLinks('Studie | www.test.de/studie');
    expect(links).toEqual([{ title: 'Studie', url: 'https://www.test.de/studie', description: '' }]);
  });
});
