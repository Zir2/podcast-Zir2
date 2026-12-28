import { Hono, type MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { compress } from 'hono/compress';
import { HTTPException } from 'hono/http-exception';
import { serveStatic } from '@hono/node-server/serve-static';
import type { Sql } from '../../server/db.ts';
import { hasPgCode } from '../../server/http.ts';
import { requireUser, type StellaEnv } from './auth.ts';
import { authApi } from './api/auth.ts';
import { projectsApi } from './api/projects.ts';
import { tokensApi } from './api/tokens.ts';
import { adminApi } from './api/admin.ts';

export interface StellaAppOptions {
  sql: Sql;
  // null = nur API (Entwicklung: Vite liefert die Oberflaeche aus)
  staticDir: string | null;
  log?: (msg: string) => void;
  /** Umgebung (Tests); Standard process.env */
  env?: Record<string, string | undefined>;
  /** fuer OpenRouter (Tests ersetzen es) */
  fetchFn?: typeof fetch;
}

export function createStellaApp({ sql, staticDir, log = console.error, env = process.env, fetchFn = fetch }: StellaAppOptions) {
  const app = new Hono<StellaEnv>();

  app.use('*', async (c, next) => {
    await next();
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('X-Frame-Options', 'DENY');
    c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
    // Stella ist ein internes Werkzeug - nie in Suchmaschinen.
    c.header('X-Robots-Tag', 'noindex, nofollow');
  });

  // Bewusst ohne Datenbank: "lebt der Prozess?" (Spec 6). Waehrend einer
  // Migration lebt er.
  const health = (c: Parameters<MiddlewareHandler>[0]) => c.json({ ok: true, service: 'stella' });
  app.get('/api/health', health);
  app.get('/healthz', (c) => c.text('ok\n'));

  app.use('*', compress());
  app.use('/api/*', async (c, next) => {
    await next();
    c.header('Cache-Control', 'no-store');
  });
  app.use('/api/*', sameOriginWrites);
  app.use('/api/*', bodyLimit({ maxSize: 1024 * 1024, onError: (c) => c.json({ error: 'Anfrage zu groß.' }, 413) }));

  app.route('/api/auth', authApi(sql, env));
  app.use('/api/projects/*', requireUser(sql));
  app.use('/api/projects', requireUser(sql));
  app.route('/api/projects', projectsApi(sql, { env, fetchFn, log }));
  app.use('/api/tokens/*', requireUser(sql));
  app.use('/api/tokens', requireUser(sql));
  app.route('/api/tokens', tokensApi(sql));
  app.use('/api/admin/*', requireUser(sql));
  app.route('/api/admin', adminApi(sql, env));
  app.all('/api/*', (c) => c.json({ error: 'Nicht gefunden.' }, 404));

  if (staticDir) {
    app.use('*', async (c, next) => {
      if (/(^|\/)\./.test(c.req.path)) return c.text('Forbidden', 403);
      await next();
    });
    app.use('/assets/*', serveStatic({
      root: staticDir,
      onFound: (_p, c) => { c.header('Cache-Control', 'public, max-age=31536000, immutable'); },
    }));
    app.get('/assets/*', (c) => c.text('Not Found', 404));
    const noCacheForHtml = (path: string, c: Parameters<MiddlewareHandler>[0]) => {
      if (path.endsWith('.html')) c.header('Cache-Control', 'no-cache, must-revalidate');
    };
    app.use('*', serveStatic({ root: staticDir, onFound: noCacheForHtml }));
    app.get('*', serveStatic({ root: staticDir, path: 'index.html', onFound: noCacheForHtml }));
  }

  app.onError((error, c) => {
    if (error instanceof HTTPException) return error.getResponse();
    // Regeln aus der Datenbank (Trigger, Pruefungen) mit ihrem eigenen Satz zurueckgeben.
    if (hasPgCode(error, 'P0001')) return c.json({ error: (error as Error).message }, 409);
    if (hasPgCode(error, '23505')) return c.json({ error: 'Das gibt es schon.' }, 409);
    log(`Fehler bei ${c.req.method} ${c.req.path}: ${error instanceof Error ? error.stack : String(error)}`);
    return c.json({ error: 'Interner Fehler.' }, 500);
  });

  return app;
}

// Wie bei der Webseite (server/app.ts): Schreibzugriffe nur von der eigenen Seite
// und nur als JSON. Zusammen mit dem SameSite-Cookie gegen CSRF.
const sameOriginWrites: MiddlewareHandler = async (c, next) => {
  if (c.req.method === 'GET' || c.req.method === 'HEAD' || c.req.method === 'OPTIONS') return next();
  const origin = c.req.header('origin');
  if (origin) {
    let originHost: string;
    try {
      originHost = new URL(origin).host.toLowerCase();
    } catch {
      return c.json({ error: 'Ungültige Herkunft.' }, 403);
    }
    if (originHost !== (c.req.header('host') ?? '').toLowerCase()) {
      return c.json({ error: 'Anfrage von fremder Seite abgelehnt.' }, 403);
    }
  }
  const type = c.req.header('content-type') ?? '';
  if (c.req.method !== 'DELETE' && !type.startsWith('application/json')) {
    return c.json({ error: 'Content-Type application/json erwartet.' }, 415);
  }
  return next();
};
