import { Hono } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import type { Sql } from '../../../server/db.ts';
import { FailureLimiter, getDummyHash, PASSWORD_MAX_LENGTH, verifyPassword } from '../../../server/auth.ts';
import { clientIp, fail, isHttps, readBody, requiredString } from '../../../server/http.ts';
import { createSession, deleteSession, getSessionUser, SESSION_COOKIE, SESSION_MAX_AGE_SECONDS, type StellaEnv } from '../auth.ts';

const WINDOW_MS = 15 * 60 * 1000;

// Kein Registrieren: Stella hat genau einen Besitzer, angelegt per Kommandozeile
// (npm run stella:owner -- <email>).
export function authApi(sql: Sql) {
  const api = new Hono<StellaEnv>();
  const byIp = new FailureLimiter(10, WINDOW_MS);
  const byEmail = new FailureLimiter(30, WINDOW_MS);
  void getDummyHash();

  api.post('/login', async (c) => {
    const body = await readBody(c);
    const email = requiredString(body, 'email', { min: 3, max: 320 }).trim();
    const password = requiredString(body, 'password', { max: PASSWORD_MAX_LENGTH });
    const ip = clientIp(c);
    const key = email.toLowerCase();
    if (byIp.isBlocked(ip) || byEmail.isBlocked(key)) fail(429, 'Zu viele Fehlversuche. Bitte in 15 Minuten erneut versuchen.');

    const [user] = await sql<{ id: string; email: string; password_hash: string | null }[]>`
      select id, email, password_hash from users where lower(email) = ${key}
    `;
    const ok = user?.password_hash
      ? await verifyPassword(password, user.password_hash)
      : (await verifyPassword(password, await getDummyHash()), false);
    if (!ok || !user) {
      byIp.recordFailure(ip);
      byEmail.recordFailure(key);
      fail(401, 'E-Mail oder Passwort ist falsch.');
    }
    byIp.reset(ip);
    byEmail.reset(key);
    setCookie(c, SESSION_COOKIE, await createSession(sql, user.id), {
      httpOnly: true,
      secure: isHttps(c),
      sameSite: 'Lax',
      path: '/',
      maxAge: SESSION_MAX_AGE_SECONDS,
    });
    return c.json({ user: { email: user.email } });
  });

  api.post('/logout', async (c) => {
    await deleteSession(sql, getCookie(c, SESSION_COOKIE));
    deleteCookie(c, SESSION_COOKIE, { path: '/', secure: isHttps(c) });
    return c.json({ ok: true });
  });

  api.get('/me', async (c) => {
    const user = await getSessionUser(sql, getCookie(c, SESSION_COOKIE));
    return c.json({ user: user ? { email: user.email } : null });
  });

  return api;
}
