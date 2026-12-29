/**
 * Klassen der Studio-Bausteine. Komponenten stehen in ./index.tsx; hier liegt nur,
 * was auch Links (<Link>, <a>) oder Dateifelder (<label>) brauchen.
 */
export type ButtonVariant = 'primary' | 'secondary' | 'quiet' | 'danger' | 'destroy';
export type ButtonSize = 'md' | 'sm';

const BUTTON_BASE =
  'inline-flex items-center justify-center gap-2 rounded-control font-medium transition-[color,background-color,border-color,transform] duration-150 enabled:active:scale-[0.97] motion-reduce:transform-none disabled:cursor-not-allowed disabled:opacity-50';

const SIZE: Record<ButtonSize, string> = {
  md: 'min-h-[44px] px-3.5 text-sm md:min-h-[40px]',
  sm: 'min-h-[44px] px-2.5 text-xs md:min-h-[32px]',
};

const BUTTON: Record<ButtonVariant, string> = {
  primary: 'bg-studio-accent text-studio-on-accent hover:bg-studio-accent/90',
  secondary: 'border border-studio-line bg-studio-panel text-studio-ink hover:bg-studio-field',
  quiet: 'text-studio-muted hover:bg-studio-field hover:text-studio-ink',
  danger: 'border border-studio-danger/50 text-studio-danger hover:bg-studio-danger/10',
  /** Nur im Rückfrage-Dialog: die endgültige Löschung */
  destroy: 'bg-studio-danger text-studio-on-accent hover:bg-studio-danger/90',
};

export const buttonClass = (variant: ButtonVariant = 'secondary', extra = '', size: ButtonSize = 'md') =>
  `${BUTTON_BASE} ${SIZE[size]} ${BUTTON[variant]} ${extra}`;

/** Knopf nur mit Symbol; braucht immer ein aria-label */
export const iconButtonClass = (danger = false) =>
  `inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-control text-studio-muted transition-colors md:h-8 md:w-8 ${
    danger ? 'hover:bg-studio-danger/10 hover:text-studio-danger' : 'hover:bg-studio-field hover:text-studio-ink'
  }`;

/** Aktion, die wie ein Textlink aussieht */
export const linkClass = 'inline-flex items-center gap-1 py-1 text-xs text-studio-accent hover:underline disabled:opacity-50';

const FIELD =
  'rounded-control border border-studio-line bg-studio-panel text-sm text-studio-ink placeholder:text-studio-muted focus:border-studio-accent focus:outline-none aria-[invalid=true]:border-studio-danger';

export const fieldClass = `w-full min-h-[44px] px-3 py-2 md:min-h-[40px] ${FIELD}`;
/** Schmales Feld innerhalb einer Zeile; die Breite bestimmt der Inhalt oder der Aufrufer */
export const compactFieldClass = `min-h-[44px] px-2 py-1 md:min-h-[32px] ${FIELD}`;

export const labelClass = 'mb-1 block text-sm text-studio-muted';

/** Abgesetzte Fläche und ihre Überschrift */
export const cardClass = 'space-y-4 rounded-surface border border-studio-line bg-studio-panel p-5 md:p-6';
export const sectionTitleClass = 'text-lg font-semibold';

/** Seitenrand und Höchstbreite aller Admin-Seiten */
export const pageClass = 'mx-auto w-full max-w-6xl space-y-6 px-4 py-6 text-studio-ink md:px-8 md:py-10';
