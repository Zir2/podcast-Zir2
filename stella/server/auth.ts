import { createHash, randomBytes } from 'node:crypto';
import type { MiddlewareHandler } from 'hono';
import { getCookie } from 'hono/cookie';
import type { Sql } from '../../server/db.ts';
import { fail } from '../../server/http.ts';

// Sitzungen wie bei der Webseite: Zufallstoken im HttpOnly-Cookie, in der
// Datenbank nur der sha256-Hash. Wer die Datenbank liest, uebernimmt keine Sitzung.

export const SESSION_COOKIE = 'stella_session';
export const SESSION_MAX_AGE_SECONDS = 14 * 24 * 60 * 60;
// Sitzung aus der Einmal-Anmeldung: kurz, damit sie nicht lange über ein Abmelden im Admin hinaus lebt.
export const SSO_SESSION_MAX_AGE_SECONDS = 12 * 60 * 60;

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

export async function createSession(sql: Sql, userId: string, maxAgeSeconds = SESSION_MAX_AGE_SECONDS): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  await sql`delete from sessions where expires_at < now()`;
  await sql`
    insert into sessions (token_hash, user_id, expires_at)
    values (${sha256(token)}, ${userId}, now() + ${maxAgeSeconds} * interval '1 second')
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

export const TOKEN_PREFIX = 'stella_';

// Neuer API-Schluessel: Klartext nur fuer die einmalige Anzeige, gespeichert wird der Hash.
export async function issueToken(sql: Sql, userId: string, name: string, projectId: string | null) {
  const token = `${TOKEN_PREFIX}${randomBytes(32).toString('base64url')}`;
  const [row] = await sql<{ id: string; name: string; project_id: string | null; prefix: string; created_at: string }[]>`
    insert into api_tokens (user_id, project_id, name, token_hash, prefix)
    values (${userId}, ${projectId}, ${name}, ${sha256(token)}, ${token.slice(0, TOKEN_PREFIX.length + 6)})
    returning id, name, project_id, prefix, created_at
  `;
  return { token, row };
}

async function getTokenUser(sql: Sql, header: string | undefined): Promise<{ user: StellaUser; projectId: string | null } | null> {
  const m = header?.match(/^Bearer\s+(\S{1,200})$/i);
  if (!m || !m[1].startsWith(TOKEN_PREFIX)) return null;
  const [row] = await sql<{ id: string; email: string; project_id: string | null }[]>`
    update api_tokens t set last_used_at = now()
    from users u
    where t.token_hash = ${sha256(m[1])} and u.id = t.user_id
    returning u.id, u.email, t.project_id
  `;
  return row ? { user: { id: row.id, email: row.email }, projectId: row.project_id } : null;
}

// Sitzung (Browser) oder API-Schluessel (Authorization: Bearer stella_...).
// Ein projektgebundener Schluessel setzt scopeProjectId; die Routen pruefen das.
export function requireUser(sql: Sql): MiddlewareHandler<StellaEnv> {
  return async (c, next) => {
    const auth = c.req.header('authorization');
    if (auth) {
      const hit = await getTokenUser(sql, auth);
      if (!hit) fail(401, 'Ungültiger API-Schlüssel.');
      c.set('user', hit.user);
      c.set('via', 'token');
      c.set('scopeProjectId', hit.projectId);
      return next();
    }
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
