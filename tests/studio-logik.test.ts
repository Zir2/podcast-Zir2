import { describe, expect, it } from 'vitest';
import { summarizeApprovals, viewOf, StudioMember, StudioApproval, StudioTopic } from '../src/studio/types';
import { approvalForStatus, allApproved, allRejected, nextStatusAfterApprovals, nextEpisodeNumber, numberAfterApproval } from '../src/studio/types';
import { topicsToCsv } from '../src/studio/studioService';

const members: StudioMember[] = [
  { id: 'p', email: 'p@x.de', name: 'Patrick' },
  { id: 't', email: 't@x.de', name: 'Tobias' },
];
const a = (member_id: string, color: StudioApproval['color']): StudioApproval =>
  ({ topic_id: 'x', member_id, color, comment: color === 'gruen' ? null : 'k', updated_at: '' });

describe('Freigabe', () => {
  it('ist erst freigegeben, wenn beide Grün sind', () => {
    expect(summarizeApprovals('x', members, [a('p', 'gruen')])).toBe('offen');
    expect(summarizeApprovals('x', members, [a('p', 'gruen'), a('t', 'gruen')])).toBe('freigegeben');
  });
  it('muss geklärt werden, sobald einer Gelb oder Rot setzt', () => {
    expect(summarizeApprovals('x', members, [a('p', 'gruen'), a('t', 'gelb')])).toBe('klaeren');
    expect(summarizeApprovals('x', members, [a('t', 'rot')])).toBe('klaeren');
  });
  it('ist ohne Mitglieder nie freigegeben', () => {
    expect(summarizeApprovals('x', [], [])).toBe('offen');
  });
});

describe('Ansichten', () => {
  it('ordnet jedes Thema genau einer Ansicht zu', () => {
    expect(viewOf({ status: 'vorschlag', episode_number: null })).toBe('ideen');
    expect(viewOf({ status: 'vorschlag', episode_number: 33 })).toBe('ideen');
    expect(viewOf({ status: 'angenommen', episode_number: null })).toBe('planung');
    expect(viewOf({ status: 'in_arbeit', episode_number: null })).toBe('planung');
    expect(viewOf({ status: 'veroeffentlicht', episode_number: 32 })).toBe('archiv');
    expect(viewOf({ status: 'abgelehnt', episode_number: null })).toBe('abgelehnt');
  });
});

describe('CSV-Export', () => {
  const topic = {
    episode_number: 1, title: '=HYPERLINK("x")', status: 'vorschlag', recording_date: null,
    publish_date: null, summary: 'a;b', notes: 'Zeile "1"\nZeile 2', duration_minutes: null,
    transcript_state: null, views_first_7_days: 5, source: 'team', updated_at: '2026-12-13',
  } as unknown as StudioTopic;
  const csv = topicsToCsv([topic]);
  it('entschärft Formeln für Excel', () => expect(csv).toContain("'=HYPERLINK"));
  it('maskiert Semikolon, Anführungszeichen und Zeilenumbrüche', () => {
    expect(csv).toContain('"a;b"');
    expect(csv).toContain('"Zeile ""1""\nZeile 2"');
  });
});

describe('Status setzt eigene Freigabe', () => {
  it('Abgelehnt -> Rot, Angenommen -> Grün, sonst nichts', () => {
    expect(approvalForStatus('abgelehnt')).toBe('rot');
    expect(approvalForStatus('angenommen')).toBe('gruen');
    expect(approvalForStatus('vorschlag')).toBeNull();
    expect(approvalForStatus('in_arbeit')).toBeNull();
    expect(approvalForStatus('veroeffentlicht')).toBeNull();
  });
});

describe('Beide auf Rot oder Grün', () => {
  const members = [{ id: 'p', email: 'p@x', name: 'P' }, { id: 't', email: 't@x', name: 'T' }];
  const a = (member_id: string, color: 'gruen' | 'gelb' | 'rot') =>
    ({ topic_id: 'x', member_id, color, comment: color === 'gruen' ? null : 'k', updated_at: '' });
  it('erst abgelehnt, wenn alle Rot sind', () => {
    expect(allRejected('x', members, [a('p', 'rot')])).toBe(false);
    expect(allRejected('x', members, [a('p', 'rot'), a('t', 'gelb')])).toBe(false);
    expect(allRejected('x', members, [a('p', 'rot'), a('t', 'rot')])).toBe(true);
    expect(allRejected('x', [], [])).toBe(false);
  });
  it('erst angenommen, wenn alle Grün sind — und abgelehnte Themen kehren bei Grün/Gelb in die Planung zurück', () => {
    expect(allApproved('x', members, [a('p', 'gruen')])).toBe(false);
    expect(allApproved('x', members, [a('p', 'gruen'), a('t', 'gruen')])).toBe(true);
    expect(nextStatusAfterApprovals('vorschlag', 'x', members, [a('p', 'gruen')])).toBeNull();
    expect(nextStatusAfterApprovals('vorschlag', 'x', members, [a('p', 'gruen'), a('t', 'gruen')])).toBe('angenommen');
    // Reaktivierung aus Abgelehnt schon bei einer neuen Grün- oder Gelb-Stimme -> zurück in Planung
    expect(nextStatusAfterApprovals('abgelehnt', 'x', members, [a('p', 'gruen'), a('t', 'rot')])).toBe('angenommen');
    expect(nextStatusAfterApprovals('abgelehnt', 'x', members, [a('p', 'gelb'), a('t', 'rot')])).toBe('angenommen');
    expect(nextStatusAfterApprovals('abgelehnt', 'x', members, [a('p', 'gruen'), a('t', 'gruen')])).toBe('angenommen');
    expect(nextStatusAfterApprovals('in_arbeit', 'x', members, [a('p', 'gruen'), a('t', 'gruen')])).toBeNull();
    expect(nextStatusAfterApprovals('veroeffentlicht', 'x', members, [a('p', 'rot'), a('t', 'rot')])).toBeNull();
    expect(nextStatusAfterApprovals('vorschlag', 'x', members, [a('p', 'rot'), a('t', 'rot')])).toBe('abgelehnt');
  });
});

describe('Neues Thema in der Planung', () => {
  it('bekommt die nächste freie Folgennummer', () => {
    expect(nextEpisodeNumber([{ episode_number: 38 }, { episode_number: null }, { episode_number: 32 }])).toBe(39);
    expect(nextEpisodeNumber([])).toBe(1);
  });
});

describe('Folgennummer erst nach Freigabe', () => {
  const members = [{ id: 'p', email: 'p@x', name: 'P' }, { id: 't', email: 't@x', name: 'T' }];
  const g = (member_id: string) => ({ topic_id: 'x', member_id, color: 'gruen' as const, comment: null, updated_at: '' });
  const all = [{ episode_number: 34 }, { episode_number: null }];
  it('nur wenn alle auf Grün stehen und noch keine Nummer da ist', () => {
    const t = { id: 'x', status: 'vorschlag' as const, episode_number: null };
    expect(numberAfterApproval(t, all, members, [g('p')])).toBeNull();
    expect(numberAfterApproval(t, all, members, [g('p'), g('t')])).toBe(35);
    expect(numberAfterApproval({ ...t, episode_number: 12 }, all, members, [g('p'), g('t')])).toBeNull();
    expect(numberAfterApproval({ ...t, status: 'abgelehnt' }, all, members, [g('p'), g('t')])).toBeNull();
  });
});

describe('Persönliche Vorbereitung (0012)', () => {
  it('Vorlage nutzt nur Platzhalter, die createPackageRun befüllt', async () => {
    const { readFileSync } = await import('fs');
    const { topicVars } = await import('../src/studio/ai');
    const sql = readFileSync('db/migrations/0012_studio_persoenliche_vorbereitung.sql', 'utf8');
    const used = new Set([...sql.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map(m => m[1]));
    const provided = Object.keys({
      ...topicVars({ episode_number: null, title: 'T', summary: null, notes: null, recording_date: null }, [], ''),
      person: '', partner: '',
    });
    expect(used).toContain('person');
    for (const k of used) expect(provided).toContain(k);
  });
});
