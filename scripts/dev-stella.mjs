// Startet Stella zum Entwickeln: API (Port 3002) und Vite (Port 5174).
// Oberflaeche: http://localhost:5174, Login admin@zir.test / zukunft (nur lokal).
// Postgres muss laufen (`npm run db:up`); die Datenbank "stella" wird bei Bedarf angelegt.
import { spawn } from 'node:child_process';
import postgres from 'postgres';

const shell = process.platform === 'win32';
const base = process.env.STELLA_ADMIN_DB_URL ?? 'postgres://zir:zir@localhost:54329/zir';
const databaseUrl = process.env.STELLA_DATABASE_URL ?? 'postgres://zir:zir@localhost:54329/stella';

if (!process.env.STELLA_DATABASE_URL) {
  const admin = postgres(base, { max: 1, onnotice: () => {} });
  try {
    const [row] = await admin`select 1 as ok from pg_database where datname = 'stella'`;
    if (!row) {
      await admin.unsafe('create database stella');
      console.log('Lokale Datenbank "stella" angelegt.');
    }
  } finally {
    await admin.end();
  }
}

const procs = [
  spawn('npm', ['run', 'dev:stella:api'], {
    stdio: 'inherit',
    shell,
    env: { ...process.env, DATABASE_URL: databaseUrl, PORT: '3002', SERVE_STATIC: '0', STELLA_DEV_OWNER: '1' },
  }),
  spawn('npm', ['run', 'dev:stella:web'], { stdio: 'inherit', shell }),
];

const stopAll = (code = 0) => {
  for (const p of procs) if (p.exitCode === null) p.kill('SIGTERM');
  process.exitCode = code;
};
for (const p of procs) p.on('exit', (code) => stopAll(code ?? 0));
process.on('SIGINT', () => stopAll());
process.on('SIGTERM', () => stopAll());
