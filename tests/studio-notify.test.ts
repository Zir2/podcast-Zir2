import { describe, expect, it } from 'vitest';
import { buildMail, oneLine, recipients } from '../supabase/functions/_shared/studio-notify-core';

describe('E-Mail-Hinweise', () => {
  const members = [{ email: 'a@example.org', name: 'Patrick' }, { email: 'B@example.org', name: 'Tobias' }];
  it('schickt nie an den Auslöser selbst', () => {
    expect(recipients(members, 'A@Example.org').map(m => m.name)).toEqual(['Tobias']);
  });
  it('keine Mail bei Grün, Text-Mail bei Gelb mit Kommentar und Link', () => {
    const base = { event: 'freigabe' as const, topicTitle: 'KI im Alltag', topicId: 'abc', senderName: 'Tobias', siteUrl: 'https://x.test/' };
    expect(buildMail({ ...base, color: 'gruen' })).toBeNull();
    const m = buildMail({ ...base, color: 'gelb', comment: 'Quelle fehlt' })!;
    expect(m.subject).toBe('Studio: Tobias hat „KI im Alltag“ auf Gelb gesetzt');
    expect(m.text).toContain('Kommentar: Quelle fehlt');
    expect(m.text).toContain('https://x.test/admin/studio/folge/abc');
  });
  it('Betreff ohne Zeilenumbrüche (kein Header-Trick über Titel)', () => {
    const m = buildMail({ event: 'paket', topicTitle: 'X\r\nBcc: boese@example.org', topicId: 'abc', senderName: 'P' })!;
    expect(m.subject).not.toMatch(/[\r\n]/);
    expect(oneLine('a'.repeat(300)).length).toBe(120);
  });
});
