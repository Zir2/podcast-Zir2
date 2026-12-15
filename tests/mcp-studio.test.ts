import { describe, expect, it } from 'vitest';
import { approvalError, nextTopicStatus, promptText, safeSearch, topicPatch } from '../tools/mcp-studio/src/logic';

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
  it('beide Grün setzt Vorschlag auf angenommen, beide Rot auf abgelehnt, Reaktivierung aus abgelehnt geht in Planung', () => {
    expect(nextTopicStatus('vorschlag', ['p', 't'], [{ member_id: 'p', color: 'gruen' }, { member_id: 't', color: 'gruen' }])).toBe('angenommen');
    expect(nextTopicStatus('vorschlag', ['p', 't'], [{ member_id: 'p', color: 'rot' }, { member_id: 't', color: 'rot' }])).toBe('abgelehnt');
    expect(nextTopicStatus('abgelehnt', ['p', 't'], [{ member_id: 'p', color: 'gruen' }, { member_id: 't', color: 'rot' }])).toBe('angenommen');
    expect(nextTopicStatus('in_arbeit', ['p', 't'], [{ member_id: 'p', color: 'gruen' }, { member_id: 't', color: 'gruen' }])).toBeNull();
  });
  it('Auftrag wie beim Kopieren', () => {
    expect(promptText('Sys', 'P')).toBe('Sys\n\n---\n\nP');
    expect(promptText(' ', 'P')).toBe('P');
  });
});

describe('Connector-Suche', () => {
  it('findet ohne Groß/Klein in Titel oder Zusammenfassung', async () => {
    const { matchesSearch } = await import('../tools/mcp-studio/src/logic');
    expect(matchesSearch('tiktok', 'Wie TikTok & Co. unser Denken formen', null)).toBe(true);
    expect(matchesSearch('Krypto', 'Robotaxi', 'Führerschein')).toBe(false);
    expect(matchesSearch('  ', 'egal')).toBe(true);
  });
});
