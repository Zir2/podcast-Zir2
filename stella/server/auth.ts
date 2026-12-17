import { createHash, randomBytes } from 'node:crypto';
import type { MiddlewareHandler } from 'hono';
import { getCookie } from 'hono/cookie';
import type { Sql } from '../../server/db.ts';
import { fail } from '../../server/http.ts';

// Sitzungen wie bei der Webseite: Zufallstoken im HttpOnly-Cookie, in der
// Datenbank nur der sha256-Hash. Wer die Datenbank liest, uebernimmt keine Sitzung.

export const SESSION_COOKIE = 'stella_session';
export const SESSION_MAX_AGE_SECONDS = 14 * 24 * 60 * 60;

export interface StellaUser {
  id: string;
  email: string;
}

export type StellaEnv = {
  Variables: {
    user: StellaUser;
    via: 'session' | 'token';
    // Projektgebundener Schluessel: nur dieses Projekt. null = alles des Besitzers.
    scopeProjectId: string | null;
  };
};

export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export async function createSession(sql: Sql, userId: string): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  await sql`delete from sessions where expires_at < now()`;
  await sql`
    insert into sessions (token_hash, user_id, expires_at)
    values (${sha256(token)}, ${userId}, now() + ${SESSION_MAX_AGE_SECONDS} * interval '1 second')
  `;
  return token;
}

export async function getSessionUser(sql: Sql, token: string | undefined): Promise<StellaUser | null> {
  if (!token || token.length > 100) return null;
  const [user] = await sql<StellaUser[]>`
    select u.id, u.email from sessions s join users u on u.id = s.user_id
    where s.token_hash = ${sha256(token)} and s.expires_at > now()
  `;
  return user ?? null;
}

export async function deleteSession(sql: Sql, token: string | undefined): Promise<void> {
  if (!token) return;
  await sql`delete from sessions where token_hash = ${sha256(token)}`;
}

// Etappe 1: nur Sitzung. API-Schluessel kommen in Etappe 4 hier dazu.
export function requireUser(sql: Sql): MiddlewareHandler<StellaEnv> {
  return async (c, next) => {
    const user = await getSessionUser(sql, getCookie(c, SESSION_COOKIE));
    if (!user) fail(401, 'Nicht angemeldet.');
    c.set('user', user);
    c.set('via', 'session');
    c.set('scopeProjectId', null);
    await next();
  };
}

export async function audit(
  sql: Sql,
  user: StellaUser | null,
  via: 'session' | 'token' | 'cli',
  action: string,
  entity: string,
  entityId: string | null,
  data?: Record<string, unknown>
): Promise<void> {
  await sql`
    insert into audit_events (user_id, via, action, entity, entity_id, data)
    values (${user?.id ?? null}, ${via}, ${action}, ${entity}, ${entityId}, ${data ? sql.json(data as never) : null})
  `;
}
