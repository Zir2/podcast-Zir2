import { beforeEach, describe, expect, it } from 'vitest';

// Minimaler Browser-Ersatz: localStorage und document.cookie
const store = new Map<string, string>();
let cookieWrites: string[] = [];
Object.assign(globalThis, {
  localStorage: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  },
  document: {
    get cookie() { return ''; },
    set cookie(v: string) { cookieWrites.push(v); },
  },
});

const { getConsentStatus, revokeConsent, setConsentStatus } = await import('../src/lib/cookieConsent');

describe('Cookie-Einwilligung', () => {
  beforeEach(() => {
    store.clear();
    cookieWrites = [];
  });

  it('„Ablehnen“ bleibt gespeichert, der Banner kommt nicht wieder', () => {
    expect(getConsentStatus()).toBe('pending');
    setConsentStatus('declined');
    expect(getConsentStatus()).toBe('declined');
    expect(cookieWrites.some((c) => c.startsWith('zir_session_id=;'))).toBe(true);
  });

  it('Widerruf im Impressum gilt als Ablehnen und bleibt gespeichert', () => {
    setConsentStatus('accepted');
    revokeConsent();
    expect(getConsentStatus()).toBe('declined');
  });
});
