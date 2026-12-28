import { describe, expect, it } from 'vitest';
import { migrationPart } from './migrationPart';
import { readFileSync } from 'fs';
import {
  compactExistingTopics,
  compactFrequentTerms,
  compactSuccessPattern,
  compactVoiceForTopics,
  isDuplicateTitle,
  linksForTopicsPrompt,
  parseTopicsResult,
  successPattern,
  suggestionNotes,
} from '../src/studio/topicFinder';

describe('Themenfinder', () => {
  it('teilt nach Median ein: pushen, halten, pausieren', () => {
    const rows = successPattern([
      { episode_number: 1, title: 'A', views_first_7_days: 30 },
      { episode_number: 2, title: 'B', views_first_7_days: 12 },
      { episode_number: 3, title: 'C', views_first_7_days: 4 },
      { episode_number: 4, title: 'D', views_first_7_days: 13 },
      { episode_number: 5, title: 'E', views_first_7_days: null },
    ]);
    expect(Object.fromEntries(rows.map(r => [r.number, r.pattern]))).toEqual({ 1: 'pushen', 2: 'halten', 3: 'pausieren', 4: 'halten', 5: null });
  });

  it('liest Vorschläge tolerant und filtert ungültige Links', () => {
    const s = parseTopicsResult('Gern!\n```json\n{"themen":[{"titel":"Robotaxi in Deutschland","worum":"x","warum":"Konflikt","muster":"pushen","aehnliche_folgen":[15,"1"],"quellen":[{"titel":"A","url":"https://a.de"},{"titel":"B","url":"ftp://b"}]},{"titel":"  "}]}\n```');
    expect(s).toHaveLength(1);
    expect(s[0].similar).toEqual([15, 1]);
    expect(s[0].sources).toEqual([{ title: 'A', url: 'https://a.de' }]);
    expect(() => parseTopicsResult('kein json')).toThrow();
  });

  it('erkennt doppelte Titel', () => {
    const existing = [{ title: 'Robotaxi statt Führerschein? Warum in Deutschland noch keins fährt' }];
    expect(isDuplicateTitle('Robotaxi statt Führerschein – warum fährt in Deutschland noch keins?', existing)).toBe(true);
    expect(isDuplicateTitle('Deepfakes und Demokratie', existing)).toBe(false);
  });

  it('schreibt Begründung und Quellen in die Notizen', () => {
    const n = suggestionNotes({ title: 't', summary: '', why: 'weil', pattern: 'pushen', similar: [3], sources: [{ title: 'A', url: 'https://a.de' }] }, new Date('2026-12-14'));
    expect(n).toContain('Warum: weil');
    expect(n).toContain('#3');
    expect(n).toContain('https://a.de');
  });

  it('die Vorlage nutzt nur bekannte Platzhalter (inkl. 0008 & 0009)', () => {
    const sql = migrationPart('20261214140000_studio_stufe3_themenfinder.sql');
    const used = new Set([...sql.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map(m => m[1]));
    expect([...used].sort()).toEqual(['anzahl', 'erfolgsmuster', 'haeufige_begriffe', 'stimmprofil', 'vorhandene_themen']);

    for (const file of ['db/migrations/0008_studio_themenfinder_links.sql', 'db/migrations/0009_studio_themenfinder_kompakt.sql']) {
      const mSql = readFileSync(file, 'utf8');
      const mUsed = new Set([...mSql.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map(m => m[1]));
      expect([...mUsed].sort()).toEqual(['anzahl', 'erfolgsmuster', 'gesammelte_links', 'haeufige_begriffe', 'stimmprofil', 'vorhandene_themen']);
    }
  });

  it('komprimiert Erfolgsmuster, geplante Dubletten, Begriffe und Stimmprofil token-sparsam', () => {
    const patternText = compactSuccessPattern([
      { episode_number: 31, title: 'Buchrücken ab, Scanner an – Wie KI-Konzerne heimlich unser Weltwissen schreddern', views_first_7_days: 29 },
      { episode_number: 28, title: 'Kognitiver Muskelkater – Verlernen wir das Denken oder rettet uns KI', views_first_7_days: 12 },
      { episode_number: 23, title: 'Das Schreckgespenst der IT: Warum reines Coden eine tote Fähigkeit ist', views_first_7_days: 4 },
    ]);
    expect(patternText).toContain('Stark (mehr davon): #31 Buchrücken ab, Scanner an (29)');
    expect(patternText).toContain('Schwach (meiden): #23 Das Schreckgespenst der IT (4)');
    expect(patternText).toContain('Weitere erschienene Folgen (nicht wiederholen): #28 Kognitiver Muskelkater');
    expect(patternText).not.toContain('schreddern');
    expect(patternText).not.toContain('(halten)');

    const existingText = compactExistingTopics([
      { episode_number: null, title: 'Robotaxis: Warum fährt in Deutschland noch keins?', status: 'vorschlag' },
      { episode_number: 36, title: 'Robotaxi statt Führerschein? Warum in Deutschland noch keins fährt', status: 'geplant' },
      { episode_number: 37, title: 'Krypto 2026 – Was ist vom großen Hype übrig?', status: 'geplant' },
      { episode_number: null, title: 'Krypto 2026: Was ist vom Hype übrig?', status: 'vorschlag' },
    ]);
    expect(existingText).toBe('#36 Robotaxi statt Führerschein; #37 Krypto 2026');

    const termsText = compactFrequentTerms([
      { id: '1', number: 10, title: 'Energie', description: '', date: '2026-01-01', transcript: 'Das Robotaxi fährt.' },
      { id: '2', number: 15, title: 'China', description: '', date: '2026-01-01', transcript: 'Ein Robotaxi kommt.' },
      { id: '3', number: 31, title: 'Scanner', description: '', date: '2026-01-01', transcript: 'Wieder Robotaxi hier.' },
    ]);
    expect(termsText).toBe('Robotaxi (#10,#15,#31)');

    const voiceText = compactVoiceForTopics(
      'Merkmale:\n- Locker, duzend\n- Einstieg: Patrick sagt „Hey, hey, hey“\n\nNie:\n- Werbesprech',
    );
    expect(voiceText).toBe('Locker, duzend; Nie: Werbesprech');
    expect(voiceText).not.toContain('Hey, hey');
  });

  it('formatiert gesammelte Folgen-Links für den Themenfinder-Prompt', () => {
    const text = linksForTopicsPrompt([
      {
        id: 'e15',
        number: 15,
        title: 'China-Roboter',
        description: '',
        date: '2026-03-01',
        transcript: '',
        links: [{ title: 'IFR World Robotics', url: 'https://ifr.org/report', description: 'Fabrikzahlen' }],
      },
    ]);
    expect(text).toContain('#15 China-Roboter → IFR World Robotics (https://ifr.org/report) — Fabrikzahlen');
  });
});
