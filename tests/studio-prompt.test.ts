import { describe, expect, it } from 'vitest';
import { buildNotebookPrompt, buildPersonalNotebookPrompt, personProfile } from '../src/studio/prompt';

describe('NotebookLM-Prompt', () => {
  const archive = [
    { episode_number: 31, title: 'Bücher scannen', summary: 'Trainingsdaten aus Büchern' },
    { episode_number: 32, title: 'Chip-Dilemma', summary: null },
  ];
  const p = buildNotebookPrompt(
    { episode_number: 33, title: 'Der Algorithmus erzieht dich', summary: null, notes: 'Feeds live zeigen', recording_date: '2027-01-05' },
    archive,
  );

  it('enthält Thema, Notizen und Aufnahmedatum', () => {
    expect(p).toContain('THEMA: Folge #33: Der Algorithmus erzieht dich');
    expect(p).toContain('Feeds live zeigen');
    expect(p).toContain('AUFNAHME: 05.01.2027');
    expect(p).not.toContain('WORUM ES GEHT');
  });

  it('listet erschienene Folgen absteigend für den Dopplungs-Check', () => {
    expect(p.indexOf('#32 Chip-Dilemma')).toBeLessThan(p.indexOf('#31 Bücher scannen'));
  });

  it('verlangt Quellen mit Datum', () => {
    expect(p).toContain('Quelle und Datum');
  });
});

describe('Persönlicher NotebookLM-Auftrag', () => {
  const voice = 'Merkmale:\n- locker\n\n## Patrick\n- Blickwinkel: Alltag\n\n## Tobias\n- Blickwinkel: Technik';
  const topic = { episode_number: 33, title: 'Algorithmus', summary: null, notes: null, recording_date: null };
  it('liest den Abschnitt einer Person aus dem Stimmprofil', () => {
    expect(personProfile(voice, 'Patrick')).toBe('- Blickwinkel: Alltag');
    expect(personProfile(voice, 'tobias')).toBe('- Blickwinkel: Technik');
    expect(personProfile(voice, 'Anna')).toBe('');
  });
  it('ersetzt nur die Aufgabe, Thema und Regeln bleiben wie im allgemeinen Auftrag', () => {
    const general = buildNotebookPrompt(topic, []);
    const p = buildPersonalNotebookPrompt(topic, [], 'Patrick', 'Tobias', voice);
    expect(p).toContain('persönliche Vorbereitung für Patrick');
    expect(p).toContain('PROFIL VON PATRICK:\n- Blickwinkel: Alltag');
    expect(p).toContain('Blickwinkel: Technik');
    expect(p).toContain('THEMA: Folge #33: Algorithmus');
    expect(p).toContain('REGELN:');
    expect(p).not.toContain('Gesprächsleitfaden');
    expect(general).toContain('Gesprächsleitfaden');
  });
});
