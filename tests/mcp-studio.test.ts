import { describe, expect, it } from 'vitest';
import { approvalError, promptText, safeSearch, topicPatch } from '../tools/mcp-studio/src/logic';

describe('Claude-Connector', () => {
  it('entschärft Suchwörter für den Filter', () => {
    expect(safeSearch('KI, (Zukunft)*%')).toBe('KI Zukunft');
  });
  it('übernimmt nur gesetzte Felder, leerer Text leert', () => {
    expect(topicPatch({ id: 'x', summary: '', notes: ' neu ', title: undefined }, ['title', 'summary', 'notes']))
      .toEqual({ summary: null, notes: 'neu' });
  });
  it('Gelb und Rot nur mit Kommentar', () => {
    expect(approvalError('gruen')).toBeNull();
    expect(approvalError('rot', ' ')).toContain('Kommentar');
    expect(approvalError('blau')).toContain('Farbe');
  });
  it('Auftrag wie beim Kopieren', () => {
    expect(promptText('Sys', 'P')).toBe('Sys\n\n---\n\nP');
    expect(promptText(' ', 'P')).toBe('P');
  });
});
