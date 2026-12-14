import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { DEMO_MODE, parseSeedSql } from '../src/studio/demo';

describe('Demo-Modus', () => {
  const rows = parseSeedSql(readFileSync('supabase/seed/studio_import_redaktionsplan.sql', 'utf8'));

  it('liest alle 53 Einträge aus der Seed-Datei', () => {
    expect(rows).toHaveLength(53);
    const t33 = rows.find(r => r.episode_number === 33);
    expect(t33?.title).toContain('Algorithmus');
    expect(t33?.recording_date).toBe('2027-01-05');
  });

  it('übernimmt Zahlen, NULL und mehrzeilige Texte richtig', () => {
    const t32 = rows.find(r => r.episode_number === 32);
    expect(t32?.views_first_7_days).toBe(21);
    expect(t32?.notes).toBeNull();
    expect(rows.some(r => (r.notes ?? '').includes('\n'))).toBe(true);
  });

  it('ist ohne VITE_STUDIO_DEMO=1 aus', () => {
    expect(DEMO_MODE).toBe(false);
  });
});
