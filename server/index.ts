import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { serve } from '@hono/node-server';
import { createApp } from './app.ts';
import { createDb, requireDatabaseUrl } from './db.ts';
import { ensureDevAdmin } from './devAdmin.ts';
import { migrate } from './migrate.ts';
import { scheduleDailySync, syncRssFeed } from './rssSync.ts';

const databaseUrl = requireDatabaseUrl();
const sql = createDb(databaseUrl);

// Postgres startet in Coolify unter Umstaenden nach der App. Statt sofort
// abzustuerzen, eine Weile auf die Datenbank warten.
for (let attempt = 1; ; attempt++) {
  try {
    await migrate(sql);
    break;
  } catch (error) {
    const code = (error as { code?: string }).code;
    const unreachable = ['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'ETIMEDOUT', 'CONNECT_TIMEOUT', '57P03'];
    if (!unreachable.includes(code ?? '') || attempt >= 30) throw error;
    console.log(`Datenbank noch nicht erreichbar (${code}), neuer Versuch in 2 s ...`);
    await new Promise((r) => setTimeout(r, 2000));
  }
}

await ensureDevAdmin(sql, databaseUrl);

const port = Number(process.env.PORT ?? 3000);
const staticDir = process.env.SERVE_STATIC === '0' ? null : resolve(process.env.STATIC_DIR ?? 'dist');
if (staticDir && !existsSync(resolve(staticDir, 'index.html'))) {
  console.warn(`Warnung: ${staticDir}/index.html fehlt - erst "npm run build" ausfuehren.`);
}

const app = createApp({ sql, staticDir, runRssSync: () => syncRssFeed(sql) });
const stopSchedule = process.env.RSS_SYNC_SCHEDULE === 'off' ? () => {} : scheduleDailySync(sql);

const server = serve({ fetch: app.fetch, port }, (info) => {
  console.log(`Server laeuft auf http://localhost:${info.port}${staticDir ? '' : ' (nur API)'}`);
});

function shutdown() {
  stopSchedule();
  server.close(() => {
    sql.end({ timeout: 5 }).finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(0), 10_000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
