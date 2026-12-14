import { describe, expect, it } from 'vitest';
import { frequentTermsWithoutEpisode, searchArchive, similarEpisodes, tokens, type ArchiveEpisode } from '../src/studio/archive';

const ep = (number: number, title: string, transcript: string, description = ''): ArchiveEpisode =>
  ({ id: `e${number}`, number, title, description, date: '2026-01-01', transcript });

const archive = [
  ep(31, 'Buchrücken ab, Scanner an', 'Die Konzerne scannen Bücher für Trainingsdaten. Urheberrecht ist das Problem. Robotaxi kurz erwähnt.'),
  ep(15, 'China gegen Made in Germany: Roboter', 'Roboter aus China sind billig. Robotaxi fährt in Wuhan. Kinder spielen mit Robotern.'),
  ep(10, 'AI frisst unseren Planeten', 'Rechenzentren brauchen Energie. Robotaxi braucht Strom. Kinder fragen nach Klima.'),
  ep(9, 'Die digitale Enteignung', 'Windows 10 Support endet. Kinder nutzen alte Rechner. Abo statt Kauf.'),
];

describe('Archiv', () => {
  it('filtert Füllwörter und kurze Wörter', () => {
    expect(tokens('Also halt eigentlich KI-Agenten und Robotaxi, ja 2026')).toEqual(['ki-agenten', 'robotaxi']);
  });

  it('Volltextsuche: alle Wörter müssen vorkommen, Treffer mit Ausschnitt', () => {
    const hits = searchArchive(archive, 'robotaxi kinder');
    expect(hits.map(h => h.episode.number)).toEqual([15, 10]);
    expect(hits[0].snippets[0]).toContain('Robotaxi');
    expect(searchArchive(archive, '"made in germany"').map(h => h.episode.number)).toEqual([15]);
    expect(searchArchive(archive, '   ')).toEqual([]);
  });

  it('Dopplungs-Check findet die passende alte Folge zuerst', () => {
    const s = similarEpisodes('Bücher scannen für KI-Training und das Urheberrecht', archive);
    expect(s[0].episode.number).toBe(31);
    expect(s[0].shared).toContain('urheberrecht');
    expect(similarEpisodes('', archive)).toEqual([]);
  });

  it('häufige Begriffe ohne eigene Folge', () => {
    const t = frequentTermsWithoutEpisode(archive, 10, 3);
    expect(t.find(x => x.term === 'robotaxi')?.episodes).toEqual([10, 15, 31]);
    expect(t.find(x => x.term === 'roboter')).toBeUndefined(); // steht im Titel von #15
  });
});
