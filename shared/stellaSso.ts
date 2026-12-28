// Einmal-Anmeldung Webseite → Stella. Die Webseite stellt für die angemeldete
// Person einen kurzlebigen Schein aus (HMAC-SHA256 mit STELLA_SSO_SECRET), Stella
// prüft ihn und legt ihre eigene Sitzung an. Stella hat damit keinen eigenen Login.
//
// Läuft in beiden Servern ohne Build (Type Stripping): nur Typ-Syntax.

import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const SSO_TTL_SECONDS = 60;
export const SSO_SECRET_MIN_LENGTH = 32;

export interface SsoClaims {
  email: string;
  /** Pfad in Stella, auf den nach der Anmeldung weitergeleitet wird */
  next: string;
  /** Ablauf in Sekunden seit 1970 */
  exp: number;
  /** Einmal-Kennung gegen Wiederverwendung */
  jti: string;
}

export function ssoSecretOk(secret: string | undefined): secret is string {
  return typeof secret === 'string' && secret.trim().length >= SSO_SECRET_MIN_LENGTH;
}

/** Nur Pfade innerhalb von Stella („/p/…“), nie fremde Adressen oder „//host“. */
export function safeNextPath(next: unknown): string {
  if (typeof next !== 'string' || next.length > 500) return '/';
  if (!next.startsWith('/') || next.startsWith('//') || next.includes('\\')) return '/';
  return next;
}

const sign = (secret: string, payload: string) => createHmac('sha256', secret.trim()).update(payload).digest('base64url');

export function signSsoTicket(secret: string, email: string, next: string, nowMs = Date.now()): string {
  const claims: SsoClaims = {
    email,
    next: safeNextPath(next),
    exp: Math.floor(nowMs / 1000) + SSO_TTL_SECONDS,
    jti: randomBytes(16).toString('base64url'),
  };
  const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
  return `${payload}.${sign(secret, payload)}`;
}

/** Prüft Signatur und Ablauf. null bei jedem Fehler (keine Details nach außen). */
export function verifySsoTicket(secret: string, ticket: unknown, nowMs = Date.now()): SsoClaims | null {
  if (typeof ticket !== 'string' || ticket.length > 2000) return null;
  const [payload, sig, extra] = ticket.split('.');
  if (!payload || !sig || extra !== undefined) return null;
  const expected = Buffer.from(sign(secret, payload));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  let claims: SsoClaims;
  try {
    claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as SsoClaims;
  } catch {
    return null;
  }
  if (typeof claims.email !== 'string' || typeof claims.jti !== 'string' || typeof claims.exp !== 'number') return null;
  if (claims.exp < Math.floor(nowMs / 1000)) return null;
  return { ...claims, next: safeNextPath(claims.next) };
}
