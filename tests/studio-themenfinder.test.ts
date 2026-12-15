import { describe, expect, it } from 'vitest';
import { migrationPart } from './migrationPart';
import { readFileSync } from 'fs';
import { isDuplicateTitle, parseTopicsResult, successPattern, suggestionNotes } from '../src/studio/topicFinder';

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

  it('die Vorlage nutzt nur bekannte Platzhalter', () => {
    const sql = migrationPart('20261214140000_studio_stufe3_themenfinder.sql');
    const used = new Set([...sql.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map(m => m[1]));
    expect([...used].sort()).toEqual(['anzahl', 'erfolgsmuster', 'haeufige_begriffe', 'stimmprofil', 'vorhandene_themen']);
  });
});
