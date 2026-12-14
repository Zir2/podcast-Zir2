import { describe, expect, it } from 'vitest';
import { filesToPrune, parseEnv } from '../tools/sicherung/sicherung';
import { backupFileName } from '../src/lib/backupCore';

describe('Sicherungs-Skript', () => {
  it('liest .env mit Anführungszeichen und Kommentaren', () => {
    expect(parseEnv('# x\nSUPABASE_URL="https://a.b"\nSICHERUNG_BEHALTEN = 5\r\n')).toEqual({ SUPABASE_URL: 'https://a.b', SICHERUNG_BEHALTEN: '5' });
  });
  it('löscht nur eigene, alte Dateien', () => {
    const names = ['zir-backup-2026-12-01_03-17.json', 'zir-backup-2026-12-03_03-17.json', 'zir-backup-2026-12-02_03-17.json', 'wichtig.json'];
    expect(filesToPrune(names, 2)).toEqual(['zir-backup-2026-12-01_03-17.json']);
    expect(filesToPrune(names, 5)).toEqual([]);
  });
  it('Dateiname passt zum Löschmuster', () => {
    expect(filesToPrune([backupFileName(new Date(2026, 11, 14, 9, 5))], 0)).toEqual([]);
    expect(backupFileName(new Date(2026, 11, 14, 9, 5))).toBe('zir-backup-2026-12-14_09-05.json');
  });
});
