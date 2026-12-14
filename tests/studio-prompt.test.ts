import { describe, expect, it } from 'vitest';
import { buildNotebookPrompt } from '../src/studio/prompt';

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
