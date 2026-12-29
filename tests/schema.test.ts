import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

// server/schema.ts und db/migrations/ muessen zusammenpassen: Wer das Schema
// aendert und "npm run db:generate" vergisst, faellt hier auf.
describe('Datenbankschema', () => {
  it('hat fuer jede Aenderung eine Migration', () => {
    const out = mkdtempSync(join(process.cwd(), 'node_modules/.drizzle-check-'));
    try {
      cpSync('db/migrations', out, { recursive: true });
      const sqlFiles = () => readdirSync(out).filter((f) => f.endsWith('.sql')).sort();
      const before = sqlFiles();
      execFileSync(
        'node_modules/.bin/drizzle-kit',
        ['generate', '--dialect=postgresql', '--schema=server/schema.ts', `--out=${relative(process.cwd(), out)}`],
        { stdio: 'pipe' }
      );
      expect(sqlFiles()).toEqual(before);
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  }, 60_000);
});
