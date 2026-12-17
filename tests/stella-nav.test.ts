import { describe, expect, it } from 'vitest';
import { GLOBAL_NAV, PRIMARY_KEYS, isActive, projectNav } from '../stella/src/nav.ts';

describe('Stella-Navigation (eine Quelle für Seitenleiste und Tabs)', () => {
  it('vier feste Haupt-Tabs in fester Reihenfolge', () => {
    expect([...PRIMARY_KEYS]).toEqual(['todo', 'board', 'calendar', 'assets']);
    const keys = projectNav('p1', 'brand').map((i) => i.key);
    for (const k of PRIMARY_KEYS) expect(keys).toContain(k);
  });

  it('additiv nach Typ: solange der Typ lädt, nur Gemeinsames', () => {
    const loading = projectNav('p1', null).map((i) => i.key);
    expect(loading).not.toContain('persona');
    expect(loading).not.toContain('brand');
    expect(projectNav('p1', 'avatar').map((i) => i.key)).toContain('persona');
    expect(projectNav('p1', 'brand').map((i) => i.key)).toContain('brand');
    expect(projectNav('p1', 'brand').map((i) => i.key)).not.toContain('persona');
  });

  it('Board und Kalender teilen den Pfad, aber nur einer ist aktiv', () => {
    const items = projectNav('p1', 'brand');
    const board = items.find((i) => i.key === 'board')!;
    const calendar = items.find((i) => i.key === 'calendar')!;
    const plain = new URLSearchParams('');
    const boardQ = new URLSearchParams('view=board');
    expect(isActive(calendar, '/p/p1', plain, items)).toBe(true);
    expect(isActive(board, '/p/p1', plain, items)).toBe(false);
    expect(isActive(board, '/p/p1', boardQ, items)).toBe(true);
    expect(isActive(calendar, '/p/p1', boardQ, items)).toBe(false);
  });

  it('globale Einträge: Alle Projekte, Admin und Anleitung', () => {
    expect(GLOBAL_NAV.map((i) => i.label)).toEqual(['Alle Projekte', 'Admin', 'Anleitung']);
  });
});
