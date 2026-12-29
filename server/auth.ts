import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { and, eq, gt, lt, sql } from 'drizzle-orm';
import type { Db } from './db.ts';
import { admin_sessions, admin_users } from './schema.ts';

// ---------------------------------------------------------------------------
// Passwoerter: scrypt aus node:crypto, keine Zusatz-Bibliothek.
// Format: scrypt$N$r$p$salt$hash (Base64). Die Parameter stehen mit drin,
// damit man sie spaeter erhoehen kann, ohne alte Hashes ungueltig zu machen.
// ---------------------------------------------------------------------------

const SCRYPT_N = 2 ** 16;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LENGTH = 32;
// scrypt braucht 128 * N * r Bytes (hier 64 MiB); Nodes Default-Limit ist 32 MiB.
const MAX_MEM = 128 * 2 ** 17 * SCRYPT_R + 1024 * 1024;

export const PASSWORD_MIN_LENGTH = 12;
// Obergrenze, damit niemand mit Megabyte-Passwoertern Rechenzeit verbrennt.
export const PASSWORD_MAX_LENGTH = 256;

function scryptAsync(password: string, salt: Buffer, n: number, r: number, p: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, KEY_LENGTH, { N: n, r, p, maxmem: MAX_MEM }, (err, key) =>
      err ? reject(err) : resolve(key)
    );
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt, SCRYPT_N, SCRYPT_R, SCRYPT_P);
  return ['scrypt', SCRYPT_N, SCRYPT_R, SCRYPT_P, salt.toString('base64'), key.toString('base64')].join('$');
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, n, r, p, salt, hash] = stored.split('$');
  const N = Number(n);
  const R = Number(r);
  const P = Number(p);
  // Nur plausible Parameter akzeptieren - ein manipulierter Hash in der DB
  // soll den Server nicht mit riesigem N lahmlegen koennen.
  if (scheme !== 'scrypt' || !salt || !hash || !(N >= 2 ** 14 && N <= 2 ** 17) || R !== 8 || P !== 1) {
    return false;
  }
  const expected = Buffer.from(hash, 'base64');
  const actual = await scryptAsync(password, Buffer.from(salt, 'base64'), N, R, P);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

// Fuer unbekannte E-Mail-Adressen wird trotzdem ein Hash geprueft, damit man
// an der Antwortzeit nicht ablesen kann, ob ein Konto existiert.
let dummyHash: Promise<string> | undefined;
export function getDummyHash(): Promise<string> {
  dummyHash ??= hashPassword(randomBytes(16).toString('hex'));
  return dummyHash;
}

// ---------------------------------------------------------------------------
// Sessions: zufaelliges Token im HttpOnly-Cookie, in der DB nur sein Hash.
// Wer die Datenbank liest, kann damit keine Sitzung uebernehmen.
// ---------------------------------------------------------------------------

export const SESSION_COOKIE = 'zir_session';
export const SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

export interface AdminIdentity {
  id: string;
  email: string;
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export async function createSession(db: Db, adminId: string): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  await db.delete(admin_sessions).where(lt(admin_sessions.expires_at, sql`now()`));
  await db.insert(admin_sessions).values({
    token_hash: hashToken(token),
    admin_id: adminId,
    expires_at: sql`now() + ${SESSION_MAX_AGE_SECONDS} * interval '1 second'`,
  });
  return token;
}

export async function getSessionAdmin(db: Db, token: string | undefined): Promise<AdminIdentity | null> {
  // Ein echtes Token ist 43 Zeichen lang; alles andere gar nicht erst nachschlagen.
  if (!token || token.length > 100) return null;
  const [admin] = await db
    .select({ id: admin_users.id, email: admin_users.email })
    .from(admin_sessions)
    .innerJoin(admin_users, eq(admin_users.id, admin_sessions.admin_id))
    .where(and(eq(admin_sessions.token_hash, hashToken(token)), gt(admin_sessions.expires_at, sql`now()`)));
  return admin ?? null;
}

export async function deleteSession(db: Db, token: string | undefined): Promise<void> {
  if (!token) return;
  await db.delete(admin_sessions).where(eq(admin_sessions.token_hash, hashToken(token)));
}

// Setzt das Passwort eines Admins und legt ihn bei Bedarf an (true = neu).
// Gross- und Kleinschreibung der Adresse spielt keine Rolle.
export async function setAdminPassword(db: Db, email: string, passwordHash: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    const updated = await tx
      .update(admin_users)
      .set({ password_hash: passwordHash })
      .where(eq(sql`lower(${admin_users.email})`, email.toLowerCase()))
      .returning({ id: admin_users.id });
    if (updated.length > 0) return false;
    await tx.insert(admin_users).values({ email, password_hash: passwordHash });
    return true;
  });
}

// ---------------------------------------------------------------------------
// Bremse gegen Passwort-Raten. Bewusst im Speicher: ein Container, ein Admin.
// ---------------------------------------------------------------------------

export class FailureLimiter {
  private readonly failures = new Map<string, { count: number; resetAt: number }>();
  private readonly maxFailures: number;
  private readonly windowMs: number;

  // Keine Parameter-Properties: Node fuehrt den Server-Code ohne Build aus
  // und entfernt dabei nur Typen, transformiert aber keine Syntax.
  constructor(maxFailures: number, windowMs: number) {
    this.maxFailures = maxFailures;
    this.windowMs = windowMs;
  }

  isBlocked(key: string, now = Date.now()): boolean {
    const entry = this.failures.get(key);
    if (!entry) return false;
    if (entry.resetAt <= now) {
      this.failures.delete(key);
      return false;
    }
    return entry.count >= this.maxFailures;
  }

  recordFailure(key: string, now = Date.now()): void {
    // Aufraeumen, damit die Map bei vielen verschiedenen IPs nicht waechst
    if (this.failures.size > 10_000) {
      for (const [k, v] of this.failures) if (v.resetAt <= now) this.failures.delete(k);
    }
    const entry = this.failures.get(key);
    if (!entry || entry.resetAt <= now) {
      this.failures.set(key, { count: 1, resetAt: now + this.windowMs });
    } else {
      entry.count += 1;
    }
  }

  reset(key: string): void {
    this.failures.delete(key);
  }
}
