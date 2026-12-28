import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { serve } from '@hono/node-server';
import { createDb, requireDatabaseUrl } from '../../server/db.ts';
import { createStellaApp } from './app.ts';
import { ensureDevOwner } from './devOwner.ts';
import { migrate } from './migrate.ts';

// Stella - eigener Dienst. Eigene Datenbank (DATABASE_URL des Stella-Containers),
// eigene Migrationen. Schlaegt eine Migration fehl, endet der Prozess mit Fehler
// (unbehandelte Ausnahme -> Code 1); der Healthcheck wird nie gruen.
const databaseUrl = requireDatabaseUrl();
const sql = createDb(databaseUrl);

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

await ensureDevOwner(sql, databaseUrl);

// KI-Auftraege laufen im Prozess. Was beim letzten Halt offen war, kommt nie mehr an.
await sql`
  update generation_jobs set status = 'failed', error = 'Stella wurde neu gestartet, der Auftrag ist abgebrochen. Bitte erneut starten.', finished_at = now()
  where status in ('pending', 'running')
`;

const port = Number(process.env.PORT ?? 3000);
const staticDir = process.env.SERVE_STATIC === '0' ? null : resolve(process.env.STATIC_DIR ?? 'stella/dist');
if (staticDir && !existsSync(resolve(staticDir, 'index.html'))) {
  console.warn(`Warnung: ${staticDir}/index.html fehlt - erst "npm run build:stella" ausfuehren.`);
}

const app = createStellaApp({ sql, staticDir });
const server = serve({ fetch: app.fetch, port }, (info) => {
  console.log(`Stella laeuft auf http://localhost:${info.port}${staticDir ? '' : ' (nur API)'}`);
});

function shutdown() {
  server.close(() => {
    sql.end({ timeout: 5 }).finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(0), 10_000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
