import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { serve } from '@hono/node-server';
import { createApp } from './app.ts';
import { closeDb, createDb, dbError, requireDatabaseUrl } from './db.ts';
import { ensureDevAdmin } from './devAdmin.ts';
import { migrate } from './migrate.ts';
import { scheduleDailySync, syncRssFeed } from './rssSync.ts';

const databaseUrl = requireDatabaseUrl();
const db = createDb(databaseUrl);

// Postgres startet in Coolify unter Umstaenden nach der App. Statt sofort
// abzustuerzen, eine Weile auf die Datenbank warten.
for (let attempt = 1; ; attempt++) {
  try {
    await migrate(db);
    break;
  } catch (error) {
    const code = (dbError(error) as { code?: string }).code;
    const unreachable = ['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'ETIMEDOUT', 'CONNECT_TIMEOUT', '57P03'];
    if (!unreachable.includes(code ?? '') || attempt >= 30) throw error;
    console.log(`Datenbank noch nicht erreichbar (${code}), neuer Versuch in 2 s ...`);
    await new Promise((r) => setTimeout(r, 2000));
  }
}

await ensureDevAdmin(db, databaseUrl);

const port = Number(process.env.PORT ?? 3000);
const staticDir = process.env.SERVE_STATIC === '0' ? null : resolve(process.env.STATIC_DIR ?? 'dist');
if (staticDir && !existsSync(resolve(staticDir, 'index.html'))) {
  console.warn(`Warnung: ${staticDir}/index.html fehlt - erst "npm run build" ausfuehren.`);
}

const app = createApp({ db, staticDir, runRssSync: () => syncRssFeed(db) });
const stopSchedule = process.env.RSS_SYNC_SCHEDULE === 'off' ? () => {} : scheduleDailySync(db);

const server = serve({ fetch: app.fetch, port }, (info) => {
  console.log(`Server laeuft auf http://localhost:${info.port}${staticDir ? '' : ' (nur API)'}`);
});

function shutdown() {
  stopSchedule();
  server.close(() => {
    closeDb(db).finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(0), 10_000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
