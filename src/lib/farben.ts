// Aurora ist die Farbe der Seite. Zum Vergleichen zeigt ?farben=cyan die alte;
// die Wahl gilt, bis der Tab geschlossen wird (?farben=aurora schaltet zurueck).
export function applyColorVariant(): void {
  const chosen = new URLSearchParams(window.location.search).get('farben');
  if (chosen) sessionStorage.setItem('farben', chosen);
  const stored = sessionStorage.getItem('farben');
  // "standard" hiess die alte Variante, solange beide zur Wahl standen
  if (stored !== 'cyan' && stored !== 'standard') document.documentElement.dataset.farben = 'aurora';
}

// Im Kopf der Seite geht das Licht als Morgenrot von unten auf. Zum Vergleichen
// zeigt ?licht=aurora die fruehere Fassung mit gruenen Strahlen von oben.
export function sunrise(): { strahl: string; staub: string } | undefined {
  const chosen = new URLSearchParams(window.location.search).get('licht');
  if (chosen) sessionStorage.setItem('licht', chosen);
  return sessionStorage.getItem('licht') === 'aurora' ? undefined : { strahl: '#ff8a4c', staub: '#ffd2a8' };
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
