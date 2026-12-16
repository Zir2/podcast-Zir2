import { describe, expect, it } from 'vitest';
import {
  collectArchiveLinks,
  frequentTermsWithoutEpisode,
  searchArchive,
  similarEpisodes,
  tokens,
  type ArchiveEpisode,
} from '../src/studio/archive';

const ep = (number: number, title: string, transcript: string, description = '', links: ArchiveEpisode['links'] = []): ArchiveEpisode =>
  ({ id: `e${number}`, number, title, description, date: '2026-01-01', transcript, links });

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

  it('häufige Begriffe ohne eigene Folge: findet echte Substantive und filtert Verben/Füllwörter aus', () => {
    const noisy = archive.map(e => ({
      ...e,
      transcript: `${e.transcript} Wir bekommen und bringen meistens spannende Arbeit in der Firma, müsste funktionieren, weißt du.`,
    }));
    const t = frequentTermsWithoutEpisode(noisy, 10, 3);
    const robotaxi = t.find(x => x.term === 'robotaxi');
    expect(robotaxi?.episodes).toEqual([10, 15, 31]);
    expect(robotaxi?.label).toBe('Robotaxi');
    expect(t.find(x => x.term === 'roboter')).toBeUndefined(); // steht im Titel von #15
    for (const filler of ['bekommen', 'bringen', 'meistens', 'spannende', 'müsste', 'funktioniert', 'weißt', 'arbeit', 'firma']) {
      expect(t.find(x => x.term === filler)).toBeUndefined();
    }
  });

  it('durchsucht angehängte Folgen-Links und berücksichtigt sie beim Dopplungs-Check', () => {
    const withLinks = [
      ...archive,
      ep(20, 'Gesundheit der Zukunft', 'Kurzes Gespräch über Ärzte.', '', [
        {
          title: 'Fraunhofer-Studie zu Quantensensoren in Kliniken',
          url: 'https://www.fraunhofer.de/studie-quantensensoren-2026',
          description: 'Früherkennung mit neuer Sensorik',
        },
      ]),
    ];

    const hitsByDomain = searchArchive(withLinks, 'fraunhofer quantensensoren');
    expect(hitsByDomain.map(h => h.episode.number)).toEqual([20]);
    expect(hitsByDomain[0].matchedLinks).toHaveLength(1);
    expect(hitsByDomain[0].matchedLinks[0].url).toContain('fraunhofer.de');

    const sim = similarEpisodes('Neue Folge über Quantensensoren in Kliniken laut Fraunhofer', withLinks);
    expect(sim[0].episode.number).toBe(20);

    const collected = collectArchiveLinks(withLinks, [
      { id: 't-plan', episode_number: 39, title: 'Neue Idee', notes: 'Spannend: https://example.org/ki-gesetz' },
    ]);
    expect(collected.map(l => l.url)).toEqual([
      'https://www.fraunhofer.de/studie-quantensensoren-2026',
      'https://example.org/ki-gesetz',
    ]);
  });
});

describe('Suche: Bindestriche und kurze Begriffe', () => {
  const eps = [
    ep(15, 'Kung-Fu-Roboter aus China', 'In China trainieren Roboter Kampfsport.'),
    ep(9, 'Die digitale Enteignung', 'Der RAM wird teuer, jeder PC kostet mehr.'),
    ep(23, 'Coden ist tot', 'Programmieren und Rahmenbedingungen ändern sich.'),
  ];
  it('„China-Roboter“ sucht beide Wörter einzeln', () => {
    expect(searchArchive(eps, 'China-Roboter').map(h => h.episode.number)).toEqual([15]);
  });
  it('„RAM“ und „PC“ nur als ganzes Wort', () => {
    expect(searchArchive(eps, 'RAM').map(h => h.episode.number)).toEqual([9]);
    expect(searchArchive(eps, 'pc').map(h => h.episode.number)).toEqual([9]);
  });
});
