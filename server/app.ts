import { Hono, type MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { compress } from 'hono/compress';
import { HTTPException } from 'hono/http-exception';
import { serveStatic } from '@hono/node-server/serve-static';
import { dbError, type Db } from './db.ts';
import type { SyncResult } from './rssSync.ts';
import { buildSitemap } from './sitemap.ts';
import { adminApi } from './api/admin.ts';
import { authApi } from './api/auth.ts';
import { publicApi } from './api/public.ts';
import { studioApi, type StudioOptions } from './api/studio.ts';
import { hostOf, type AppEnv } from './http.ts';

// Uebernimmt, was vorher nginx gemacht hat (deploy/nginx/default.conf, in der Git-Historie):
// Security-Header, www-Redirect, noindex fuer die Testdomain, Cache-Header,
// SPA-Fallback und /healthz. Dazu kommen API und Sitemap.

const CANONICAL_HOST = 'www.zukunft-ist-relativ.de';
const APEX_HOST = 'zukunft-ist-relativ.de';
// Nur die Testdomain auf noindex, solange VPS und Bolt parallel laufen.
const NOINDEX_HOSTS = new Set(['zir.torinea.com']);

export interface AppOptions {
  db: Db;
  runRssSync: () => Promise<SyncResult>;
  // null = nur API, z. B. in der Entwicklung, wo Vite das Frontend ausliefert
  staticDir: string | null;
  log?: (msg: string) => void;
  studio?: StudioOptions;
}

export function createApp({ db, runRssSync, staticDir, log = console.error, studio }: AppOptions) {
  const app = new Hono<AppEnv>();

  // Fuer alle Antworten, auch Fehler und Redirects
  app.use('*', async (c, next) => {
    await next();
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('X-Frame-Options', 'SAMEORIGIN');
    c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
    if (NOINDEX_HOSTS.has(hostOf(c))) c.header('X-Robots-Tag', 'noindex, nofollow');
  });

  // Vor dem www-Redirect: Der Healthcheck kommt ueber 127.0.0.1, nicht ueber die Domain.
  app.get('/healthz', (c) => c.text('ok\n'));

  app.use('*', async (c, next) => {
    if (hostOf(c) === APEX_HOST) {
      const url = new URL(c.req.url);
      return c.redirect(`https://${CANONICAL_HOST}${url.pathname}${url.search}`, 301);
    }
    await next();
  });

  app.use('*', compress());

  // --- API ------------------------------------------------------------------

  app.use('/api/*', async (c, next) => {
    await next();
    c.header('Cache-Control', 'no-store');
  });
  app.use('/api/*', sameOriginWrites);
  // Transkripte koennen lang sein, alles andere ist klein.
  const tooLarge = (c: Parameters<MiddlewareHandler>[0]) => c.json({ error: 'Anfrage zu gross.' }, 413);
  const adminLimit = bodyLimit({ maxSize: 5 * 1024 * 1024, onError: tooLarge });
  const publicLimit = bodyLimit({ maxSize: 16 * 1024, onError: tooLarge });
  // Einwilligungsformulare bis 10 MB, als Base64 im JSON etwa ein Drittel mehr
  const fileLimit = bodyLimit({ maxSize: 15 * 1024 * 1024, onError: tooLarge });
  app.use('/api/*', (c, next) => {
    if (c.req.path.startsWith('/api/admin/studio/files/')) return fileLimit(c, next);
    return (c.req.path.startsWith('/api/admin/') ? adminLimit : publicLimit)(c, next);
  });

  app.route('/api', publicApi(db));
  app.route('/api/auth', authApi(db));
  // Studio vor dem Rest von /api/admin: eigene Pruefung, die auch
  // Studio-Schluessel (Connector) zulaesst - adminApi ueberspringt /studio.
  app.route('/api/admin/studio', studioApi(db, studio));
  app.route('/api/admin', adminApi(db, runRssSync));
  app.all('/api/*', (c) => c.json({ error: 'Nicht gefunden.' }, 404));

  // --- Sitemap aus der Datenbank, Fallback auf die statische Datei ----------

  app.get('/sitemap.xml', async (c, next) => {
    try {
      const xml = await buildSitemap(db);
      c.header('Cache-Control', 'public, max-age=3600');
      return c.body(xml, 200, { 'Content-Type': 'application/xml; charset=UTF-8' });
    } catch (error) {
      log(`Sitemap aus der DB fehlgeschlagen, nutze statische Datei: ${String(dbError(error))}`);
      await next();
    }
  });

  // --- Statische Dateien ------------------------------------------------------

  if (staticDir) {
    // Wie "location ~ /\. { deny all; }" in nginx
    app.use('*', async (c, next) => {
      if (/(^|\/)\./.test(c.req.path)) return c.text('Forbidden', 403);
      await next();
    });

    // Vite haengt an jeden Asset-Namen einen Content-Hash -> unbegrenzt cachebar.
    app.use(
      '/assets/*',
      serveStatic({
        root: staticDir,
        onFound: (_path, c) => {
          c.header('Cache-Control', 'public, max-age=31536000, immutable');
        },
      })
    );
    // Fehlendes Asset = echter 404, nicht index.html (sonst bekommt der
    // Browser HTML als JavaScript)
    app.get('/assets/*', (c) => c.text('Not Found', 404));

    // index.html darf nie gecacht werden, sonst zeigt sie nach einem Deploy
    // auf Asset-Hashes, die es nicht mehr gibt.
    const noCacheForHtml = (path: string, c: Parameters<MiddlewareHandler>[0]) => {
      if (path.endsWith('.html')) c.header('Cache-Control', 'no-cache, must-revalidate');
    };
    app.use('*', serveStatic({ root: staticDir, onFound: noCacheForHtml }));

    // SPA-Fallback: Jede unbekannte URL bekommt die App, das Routing
    // passiert im Browser (wie try_files ... /index.html).
    app.get('*', serveStatic({ root: staticDir, path: 'index.html', onFound: noCacheForHtml }));
  }

  app.onError((error, c) => {
    if (error instanceof HTTPException) return error.getResponse();
    // Ohne SQL und Werte: Die koennen personenbezogene Daten enthalten.
    const cause = dbError(error);
    log(`Fehler bei ${c.req.method} ${c.req.path}: ${cause instanceof Error ? cause.stack : String(cause)}`);
    return c.json({ error: 'Interner Fehler.' }, 500);
  });

  return app;
}

// Schreibende Anfragen nur von der eigenen Seite. Zusammen mit dem
// SameSite-Cookie verhindert das, dass eine fremde Seite im Namen eines
// eingeloggten Admins Aenderungen ausloest (CSRF).
const sameOriginWrites: MiddlewareHandler = async (c, next) => {
  if (c.req.method === 'GET' || c.req.method === 'HEAD' || c.req.method === 'OPTIONS') return next();
  const origin = c.req.header('origin');
  if (origin) {
    let originHost: string;
    try {
      originHost = new URL(origin).host.toLowerCase();
    } catch {
      return c.json({ error: 'Ungueltige Herkunft.' }, 403);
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
