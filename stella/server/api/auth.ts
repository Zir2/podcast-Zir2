import { Hono } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import type { Sql } from '../../../server/db.ts';
import { FailureLimiter, getDummyHash, PASSWORD_MAX_LENGTH, verifyPassword } from '../../../server/auth.ts';
import { clientIp, fail, isHttps, readBody, requiredString } from '../../../server/http.ts';
import { safeNextPath, ssoSecretOk, verifySsoTicket } from '../../../shared/stellaSso.ts';
import { audit, createSession, deleteSession, getSessionUser, SESSION_COOKIE, SESSION_MAX_AGE_SECONDS, SSO_SESSION_MAX_AGE_SECONDS, type StellaEnv } from '../auth.ts';

const WINDOW_MS = 15 * 60 * 1000;

// Kein Registrieren: Stella hat genau einen Besitzer, angelegt per Kommandozeile
// (npm run stella:owner -- <email>).
//
// Einmal-Anmeldung (STELLA_SSO_SECRET + STELLA_STUDIO_URL): wer im Admin-Bereich
// der Webseite angemeldet ist, kommt über /api/auth/sso ohne eigenes Passwort
// hinein, als Besitzer (die E-Mail steht im Audit). Dann ist der Passwort-Login aus.
export function authApi(sql: Sql, env: Record<string, string | undefined> = process.env) {
  const api = new Hono<StellaEnv>();
  const ssoSecret = ssoSecretOk(env.STELLA_SSO_SECRET) ? env.STELLA_SSO_SECRET : null;
  const studioUrl = env.STELLA_STUDIO_URL?.trim().replace(/\/+$/, '') || null;
  const ssoOn = Boolean(ssoSecret && studioUrl && /^https?:\/\//i.test(studioUrl));
  // Verbrauchte Scheine bis zum Ablauf merken (ein Prozess, Gültigkeit 60 s).
  const usedTickets = new Map<string, number>();
  const byIp = new FailureLimiter(10, WINDOW_MS);
  const byEmail = new FailureLimiter(30, WINDOW_MS);
  void getDummyHash();

  // Öffentlich: sagt der Oberfläche, wohin sie zum Anmelden schickt.
  api.get('/config', (c) => c.json({ sso_url: ssoOn ? `${studioUrl}/admin/stella` : null, studio_url: ssoOn ? studioUrl : null }));

  api.get('/sso', async (c) => {
    if (!ssoOn || !ssoSecret) fail(404, 'Einmal-Anmeldung ist nicht eingerichtet.');
    const claims = verifySsoTicket(ssoSecret, c.req.query('t'));
    const now = Math.floor(Date.now() / 1000);
    for (const [jti, exp] of usedTickets) if (exp < now) usedTickets.delete(jti);
    if (!claims || usedTickets.has(claims.jti)) {
      // Abgelaufen oder schon benutzt: zurück zum Admin, der stellt einen neuen aus.
      return c.redirect(`${studioUrl}/admin/stella?next=${encodeURIComponent(safeNextPath(claims?.next ?? '/'))}`, 302);
    }
    usedTickets.set(claims.jti, claims.exp);
    const [owner] = await sql<{ id: string; email: string }[]>`select id, email from users order by created_at limit 1`;
    if (!owner) fail(409, 'In Stella gibt es noch keinen Besitzer (npm run stella:owner -- <email>).');
    setCookie(c, SESSION_COOKIE, await createSession(sql, owner.id, SSO_SESSION_MAX_AGE_SECONDS), {
      httpOnly: true,
      secure: isHttps(c),
      sameSite: 'Lax',
      path: '/',
      maxAge: SSO_SESSION_MAX_AGE_SECONDS,
    });
    await audit(sql, owner, 'session', 'sso_login', 'session', null, { email: claims.email });
    return c.redirect(claims.next, 302);
  });

  api.post('/login', async (c) => {
    if (ssoOn) fail(403, 'Die Anmeldung läuft über den Admin-Bereich der Webseite.');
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
