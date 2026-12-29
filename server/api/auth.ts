import { Hono, type MiddlewareHandler } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { eq, sql } from 'drizzle-orm';
import type { Db } from '../db.ts';
import { admin_users } from '../schema.ts';
import {
  FailureLimiter,
  PASSWORD_MAX_LENGTH,
  SESSION_COOKIE,
  SESSION_MAX_AGE_SECONDS,
  createSession,
  deleteSession,
  getDummyHash,
  getSessionAdmin,
  verifyPassword,
} from '../auth.ts';
import { clientIp, fail, isHttps, readBody, requiredString, type AppEnv } from '../http.ts';

const WINDOW_MS = 15 * 60 * 1000;

export function authApi(db: Db) {
  const api = new Hono<AppEnv>();
  // Pro IP und pro Konto. Das Konto-Limit greift auch, wenn jemand ueber
  // viele IPs raet; es ist hoeher, damit Fremde den Admin nicht so leicht
  // aussperren koennen.
  const byIp = new FailureLimiter(10, WINDOW_MS);
  const byEmail = new FailureLimiter(30, WINDOW_MS);
  // Schon beim Start berechnen - sonst waere der erste Fehlversuch mit
  // unbekannter Mail messbar langsamer.
  void getDummyHash();

  api.post('/login', async (c) => {
    const body = await readBody(c);
    const email = requiredString(body, 'email', { min: 3, max: 320 }).trim();
    const password = requiredString(body, 'password', { max: PASSWORD_MAX_LENGTH });
    const ip = clientIp(c);
    const emailKey = email.toLowerCase();

    if (byIp.isBlocked(ip) || byEmail.isBlocked(emailKey)) {
      fail(429, 'Zu viele Fehlversuche. Bitte in 15 Minuten erneut versuchen.');
    }

    const [admin] = await db
      .select({ id: admin_users.id, email: admin_users.email, password_hash: admin_users.password_hash })
      .from(admin_users)
      .where(eq(sql`lower(${admin_users.email})`, emailKey));

    let ok = false;
    if (admin?.password_hash) {
      ok = await verifyPassword(password, admin.password_hash);
    } else {
      await verifyPassword(password, await getDummyHash());
    }

    if (!ok || !admin) {
      byIp.recordFailure(ip);
      byEmail.recordFailure(emailKey);
      fail(401, 'E-Mail oder Passwort ist falsch.');
    }

    byIp.reset(ip);
    byEmail.reset(emailKey);
    const token = await createSession(db, admin.id);
    setCookie(c, SESSION_COOKIE, token, {
      httpOnly: true,
      secure: isHttps(c),
      sameSite: 'Lax',
      path: '/',
      maxAge: SESSION_MAX_AGE_SECONDS,
    });
    return c.json({ user: { email: admin.email } });
  });

  api.post('/logout', async (c) => {
    await deleteSession(db, getCookie(c, SESSION_COOKIE));
    deleteCookie(c, SESSION_COOKIE, { path: '/', secure: isHttps(c) });
    return c.json({ ok: true });
  });

  // Laeuft bei jedem Seitenaufruf. "Nicht angemeldet" ist hier der Normalfall
  // und kein Fehler - sonst stuende bei jedem Besucher ein 401 in der Konsole.
  api.get('/me', async (c) => {
    const admin = await getSessionAdmin(db, getCookie(c, SESSION_COOKIE));
    return c.json({ user: admin ? { email: admin.email } : null });
  });

  return api;
}

export function requireAdmin(db: Db): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const admin = await getSessionAdmin(db, getCookie(c, SESSION_COOKIE));
    if (!admin) fail(401, 'Nicht angemeldet.');
    c.set('admin', admin);
    await next();
  };
}
