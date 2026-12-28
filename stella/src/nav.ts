import type { ProjectType } from '../shared/types.ts';

// Eine Quelle fuer Seitenleiste UND Tab-Leiste (Spec 5.1) - zwei getrennte
// Ableitungen laufen auseinander.
export interface NavItem {
  key: string;
  label: string;
  path: string;
  // Query-Parameter, die der Eintrag fuer sich beansprucht (z. B. view=board).
  query?: Record<string, string>;
  // Nur fuer diesen Projekttyp; fehlt = fuer beide.
  only?: ProjectType;
}

// Feste Reihenfolge - ein Tab, der unter dem Daumen wandert, ist ein Fehlgriff.
// „Zu posten“ vorn: das ist die Alltagsarbeit. Kampagnen stehen unter „Mehr“.
export const PRIMARY_KEYS = ['todo', 'board', 'calendar', 'assets'] as const;

export function projectNav(projectId: string, type: ProjectType | null): NavItem[] {
  const base = `/p/${projectId}`;
  const all: NavItem[] = [
    { key: 'todo', label: 'Zu posten', path: `${base}/zu-posten` },
    { key: 'board', label: 'Board', path: base, query: { view: 'board' } },
    { key: 'campaigns', label: 'Kampagnen', path: `${base}/kampagnen` },
    { key: 'calendar', label: 'Kalender', path: base },
    { key: 'assets', label: 'Assets', path: `${base}/assets` },
    { key: 'persona', label: 'Persona & Visual-DNA', path: `${base}/persona`, only: 'avatar' },
    { key: 'brand', label: 'Marke & Positionierung', path: `${base}/marke`, only: 'brand' },
    { key: 'channels', label: 'Kanäle', path: `${base}/kanaele` },
    { key: 'insights', label: 'Insights', path: `${base}/insights` },
    { key: 'settings', label: 'Projekt-Einstellungen', path: `${base}/einstellungen` },
  ];
  // Additiv: solange der Typ laedt, nur die gemeinsamen Eintraege. Nichts
  // verschwindet unter dem Daumen.
  return all.filter((i) => !i.only || i.only === type);
}

export const GLOBAL_NAV: NavItem[] = [
  { key: 'projects', label: 'Alle Projekte', path: '/' },
  { key: 'admin', label: 'Admin', path: '/admin' },
  { key: 'guide', label: 'Anleitung', path: '/anleitung' },
];

// Pfad UND beanspruchte Query vergleichen - Board und Kalender zeigen auf
// dieselbe Seite, sonst waeren beide markiert.
export function isActive(item: NavItem, pathname: string, search: URLSearchParams, siblings: NavItem[]): boolean {
  if (item.path !== pathname) return false;
  if (item.query) return Object.entries(item.query).every(([k, v]) => search.get(k) === v);
  const claimed = siblings.filter((s) => s !== item && s.path === item.path && s.query);
  return claimed.every((s) => !Object.entries(s.query!).every(([k, v]) => search.get(k) === v));
}

export function hrefOf(item: NavItem): string {
  return item.query ? `${item.path}?${new URLSearchParams(item.query)}` : item.path;
}
