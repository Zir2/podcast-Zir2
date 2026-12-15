// Startet API und Vite zusammen: `npm run dev`
// Vite (Port 5173) leitet /api an die API (Port 3001) weiter, siehe vite.config.ts.
// Postgres muss laufen: `npm run db:up`
import { spawn } from 'node:child_process';

// Unter Windows ist npm eine .cmd-Datei; die startet Node nur ueber die Shell.
const shell = process.platform === 'win32';

const procs = [
  spawn('npm', ['run', 'dev:api'], {
    stdio: 'inherit',
    shell,
    env: { ...process.env, PORT: '3001', SERVE_STATIC: '0', RSS_SYNC_SCHEDULE: 'off', DEV_ADMIN: '1' },
  }),
  spawn('npm', ['run', 'dev:web'], { stdio: 'inherit', shell }),
];

// Stirbt einer, beide beenden - sonst haengt z. B. Vite ohne API herum.
const stopAll = (code = 0) => {
  for (const p of procs) if (p.exitCode === null) p.kill('SIGTERM');
  process.exitCode = code;
};
for (const p of procs) p.on('exit', (code) => stopAll(code ?? 0));
process.on('SIGINT', () => stopAll());
process.on('SIGTERM', () => stopAll());
