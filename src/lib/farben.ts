// Aurora ist die Farbe der Seite. Zum Vergleichen zeigt ?farben=cyan die alte;
// die Wahl gilt, bis der Tab geschlossen wird (?farben=aurora schaltet zurueck).
export function applyColorVariant(): void {
  const chosen = new URLSearchParams(window.location.search).get('farben');
  if (chosen) sessionStorage.setItem('farben', chosen);
  const stored = sessionStorage.getItem('farben');
  // "standard" hiess die alte Variante, solange beide zur Wahl standen
  if (stored !== 'cyan' && stored !== 'standard') document.documentElement.dataset.farben = 'aurora';
}

/** Wert einer Farbvariable als "r, g, b" - fuer Canvas, das kein var() kennt. */
export function themeRgb(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim().split(/\s+/).join(', ');
}

/** Wie themeRgb, aber als #rrggbb. */
export function themeHex(name: string): string {
  const parts = themeRgb(name).split(', ');
  return '#' + parts.map((p) => Number(p).toString(16).padStart(2, '0')).join('');
}

/** Hintergrund im Hero zum Vergleichen: ?hero=rays, ?hero=aurora oder ?hero=soft. */
export function heroBackground(): 'rays' | 'aurora' | 'soft' {
  const chosen = new URLSearchParams(window.location.search).get('hero');
  if (chosen) sessionStorage.setItem('hero', chosen);
  const stored = sessionStorage.getItem('hero');
  return stored === 'aurora' || stored === 'soft' ? stored : 'rays';
}
