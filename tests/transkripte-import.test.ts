import { describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'fs';

describe('Import der fehlenden Transkripte', () => {
  it('legt 9 an, doppelt nichts und überschreibt nichts', async () => {
    const db = new PGlite();
    await db.exec(`
      CREATE TABLE episodes (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), episode integer NOT NULL);
      CREATE TABLE episode_transcriptions (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        episode_id uuid NOT NULL UNIQUE REFERENCES episodes(id), transcription_text text NOT NULL);
      INSERT INTO episodes (episode) SELECT generate_series(1, 32);
      INSERT INTO episode_transcriptions (episode_id, transcription_text)
        SELECT id, 'von Hand gepflegt' FROM episodes WHERE episode = 10;
    `);
    const sql = readFileSync('supabase/seed/transkripte_fehlende_folgen.sql', 'utf8');
    await db.exec(sql);
    await db.exec(sql);
    const rows = (await db.query<{ episode: number; t: string }>(
      'SELECT e.episode, t.transcription_text AS t FROM episode_transcriptions t JOIN episodes e ON e.id = t.episode_id ORDER BY 1')).rows;
    expect(rows.map(r => r.episode)).toEqual([9, 10, 14, 19, 20, 21, 22, 23, 32]);
    expect(rows.find(r => r.episode === 10)?.t).toBe('von Hand gepflegt');
    expect(rows.find(r => r.episode === 9)?.t.length).toBeGreaterThan(10000);
  });
});
