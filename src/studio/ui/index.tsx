import {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  KeyboardEvent,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
  forwardRef,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { AlertTriangle, CheckCircle2, ChevronRight, Info, Loader2, LucideIcon, MoreHorizontal, XCircle } from 'lucide-react';
import { useSlider } from './useSlider';
import { ButtonSize, ButtonVariant, buttonClass, cardClass, fieldClass, labelClass, pageClass, sectionTitleClass } from './styles';

/** Gemeinsame Bausteine aller Seiten unter /admin. Neue Seiten nur hieraus bauen. */

export function Page({ children }: { children: ReactNode }) {
  return <main className={pageClass}>{children}</main>;
}

export function PageHeader({ title, description, actions }: { title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
      <div className="min-w-0 max-w-[70ch]">
        <h1 className="text-balance text-title font-semibold tracking-tight">{title}</h1>
        {description && <p className="mt-1 text-sm text-studio-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: LucideIcon;
  busy?: boolean;
}

export function Button({ variant = 'secondary', size = 'md', icon: Icon, busy, disabled, className = '', children, type = 'button', ...rest }: ButtonProps) {
  return (
    <button type={type} disabled={disabled || busy} className={buttonClass(variant, className, size)} {...rest}>
      {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : Icon && <Icon className="h-4 w-4 shrink-0" aria-hidden />}
      {children}
    </button>
  );
}

export function Field({ label, htmlFor, hint, error, className = '', children }: {
  label: ReactNode; htmlFor?: string; hint?: ReactNode; error?: ReactNode; className?: string; children: ReactNode;
}) {
  return (
    <div className={className}>
      <label className={labelClass} htmlFor={htmlFor}>{label}</label>
      {children}
      {hint && <p className="mt-1 text-xs text-studio-muted">{hint}</p>}
      {error && <p role="alert" className="mt-1 text-sm text-studio-danger">{error}</p>}
    </div>
  );
}

export function Checkbox({ label, className = '', ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { label: ReactNode }) {
  return (
    <label className={`flex min-h-[44px] items-center gap-2 text-sm md:min-h-[32px] ${className}`}>
      <input type="checkbox" className="h-4 w-4 shrink-0" {...rest} /> {label}
    </label>
  );
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  ({ className = '', ...rest }, ref) => <input ref={ref} className={`${fieldClass} ${className}`} {...rest} />,
);
Input.displayName = 'Input';

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className = '', ...rest }, ref) => <select ref={ref} className={`${fieldClass} ${className}`} {...rest} />,
);
Select.displayName = 'Select';

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className = '', ...rest }, ref) => <textarea ref={ref} className={`${fieldClass} ${className}`} {...rest} />,
);
Textarea.displayName = 'Textarea';

/** Abgesetzte Fläche mit Überschrift. Nicht ineinander schachteln. */
export function Section({ title, actions, children, ...rest }: {
  title?: ReactNode; actions?: ReactNode; children: ReactNode; 'data-testid'?: string;
}) {
  return (
    <section className={cardClass} {...rest}>
      {(title || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          {title && <h2 className={sectionTitleClass}>{title}</h2>}
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

/** Umschalter zwischen Ansichten derselben Seite. active = null: keine Ansicht gewählt (z. B. beim Suchen). */
export function Tabs<K extends string>({ items, active, onChange, label }: {
  items: { key: K; label: string; count?: number }[]; active: K | null; onChange: (key: K) => void; label: string;
}) {
  const root = useRef<HTMLDivElement>(null);
  const { box, moving } = useSlider(root, '[aria-pressed="true"]');
  return (
    <div ref={root} role="group" aria-label={label} className="relative inline-flex max-w-full gap-0.5 overflow-x-auto rounded-control bg-studio-field p-1">
      <Slider box={box} moving={moving} className="rounded-[7px] bg-studio-panel shadow-raised" />
      {items.map(i => (
        <button key={i.key} type="button" aria-pressed={active === i.key} onClick={() => onChange(i.key)}
          className={`relative min-h-[40px] shrink-0 rounded-[7px] px-2.5 text-sm outline-offset-[-2px] transition-colors sm:px-3.5 md:min-h-[34px] ${
            active === i.key ? 'font-medium text-studio-ink' : 'text-studio-muted hover:text-studio-ink'
          }`}>
          {i.label}
          {i.count !== undefined && <span className="ml-1.5 hidden text-xs tabular-nums text-studio-muted sm:inline">{i.count}</span>}
        </button>
      ))}
    </div>
  );
}

const STAT_TINT = {
  blue: 'bg-studio-tint-blue text-studio-tint-blue-ink',
  green: 'bg-studio-tint-green text-studio-tint-green-ink',
  pink: 'bg-studio-tint-pink text-studio-tint-pink-ink',
  yellow: 'bg-studio-tint-yellow text-studio-tint-yellow-ink',
} as const;

/** Zahl, die beim Erscheinen kurz hochzählt */
export function CountUp({ value }: { value: number }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return setShown(value);
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / 700);
      setShown(Math.round(value * (1 - (1 - t) ** 3)));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <><span aria-hidden>{shown}</span><span className="sr-only">{value}</span></>;
}

/** Kennzahl auf Pastellfläche; die ganze Karte führt zum passenden Ziel. */
export function StatCard({ tint, label, value, hint, onClick }: {
  tint: keyof typeof STAT_TINT; label: string; value: ReactNode; hint: ReactNode; onClick?: () => void;
}) {
  return (
    <button type="button" onClick={onClick} disabled={!onClick}
      className={`min-w-0 rounded-surface p-2 text-left md:rounded-surface md:p-5 studio-rise transition-transform duration-200 enabled:hover:-translate-y-0.5 enabled:active:scale-[0.97] motion-reduce:transform-none ${STAT_TINT[tint]}`}>
      <span className="block text-xs font-medium leading-4 md:text-sm">{label}</span>
      <span className="mt-1 block text-lg font-semibold md:mt-3 md:text-4xl leading-none tracking-tight tabular-nums">{value}</span>
      <span className="mt-2 hidden truncate text-sm md:block">{hint}</span>
    </button>
  );
}

/** Markierung, die hinter dem gewählten Eintrag an ihren neuen Platz gleitet */
export function Slider({ box, moving, className }: { box: { x: number; y: number; width: number; height: number } | null; moving: boolean; className: string }) {
  if (!box) return null;
  return (
    <span aria-hidden className={`pointer-events-none absolute left-0 top-0 ${moving ? 'studio-glide' : ''} ${className}`}
      style={{ width: box.width, height: box.height, transform: `translate(${box.x}px, ${box.y}px)` }} />
  );
}

export type Tone = 'neutral' | 'ok' | 'wait' | 'danger';

const TONE_BADGE: Record<Tone, string> = {
  neutral: 'bg-studio-field text-studio-muted',
  ok: 'bg-studio-tint-green text-studio-tint-green-ink',
  wait: 'bg-studio-tint-yellow text-studio-tint-yellow-ink',
  danger: 'bg-studio-tint-red text-studio-tint-red-ink',
};

export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${TONE_BADGE[tone]}`}>{children}</span>;
}

const NOTICE_ICON = { info: Info, warning: AlertTriangle, error: XCircle, success: CheckCircle2 } as const;
const NOTICE_TONE = { info: 'text-studio-muted', warning: 'text-studio-wait', error: 'text-studio-danger', success: 'text-studio-ok' } as const;

/** Meldung: neutrale Fläche, nur das Symbol trägt die Farbe – so wirkt sie nie wie ein Knopf. */
export function Notice({ kind = 'info', children, action }: { kind?: keyof typeof NOTICE_ICON; children: ReactNode; action?: ReactNode }) {
  const Icon = NOTICE_ICON[kind];
  return (
    <div role={kind === 'error' ? 'alert' : undefined}
      className="flex flex-wrap items-center gap-3 rounded-control border border-studio-line bg-studio-panel px-3 py-2.5 text-sm text-studio-ink">
      <Icon className={`h-4 w-4 shrink-0 self-start mt-0.5 ${NOTICE_TONE[kind]}`} aria-hidden />
      <div className="min-w-0 flex-1">{children}</div>
      {action}
    </div>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <p className="py-10 text-center text-sm text-studio-muted">{children}</p>;
}

export function Loading({ label = 'Lädt …' }: { label?: string }) {
  return (
    <p className="flex items-center justify-center gap-2 py-20 text-sm text-studio-muted" role="status">
      <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> {label}
    </p>
  );
}

/** Selteneres zum Aufklappen, z. B. „So geht's“ */
export function Disclosure({ title, open, children }: { title: ReactNode; open?: boolean; children: ReactNode }) {
  return (
    <details className="group" open={open}>
      <summary className="inline-flex min-h-[44px] cursor-pointer list-none items-center gap-1.5 rounded-control text-sm text-studio-muted hover:text-studio-ink md:min-h-[32px] [&::-webkit-details-marker]:hidden">
        <ChevronRight className="h-4 w-4 transition-transform group-open:rotate-90" aria-hidden /> {title}
      </summary>
      <div className="pt-3">{children}</div>
    </details>
  );
}

export interface MenuItem {
  label: string;
  icon?: LucideIcon;
  danger?: boolean;
  onSelect: () => void;
}

/** Drei-Punkte-Menü für seltene Aktionen. Pfeiltasten, Pos1/Ende und Escape wie gewohnt. */
export function MoreMenu({ label, items }: { label: string; items: MenuItem[] }) {
  const [open, setOpen] = useState(false);
  const [up, setUp] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();

  const entries = () => [...(root.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])];

  useEffect(() => {
    if (!open) return;
    root.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus();
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  const toggle = () => {
    const rect = trigger.current?.getBoundingClientRect();
    // Unten am Bildschirm (Handy: über der Menüleiste) nach oben öffnen
    if (rect) setUp(rect.bottom + items.length * 44 + 80 > window.innerHeight);
    setOpen(o => !o);
  };

  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (!open) return;
    if (e.key === 'Escape') return close();
    if (e.key === 'Tab') return setOpen(false);
    const list = entries();
    const at = list.indexOf(document.activeElement as HTMLButtonElement);
    const next = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: list.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    list[(next + list.length) % list.length]?.focus();
  };

  return (
    <div ref={root} className="relative" onKeyDown={onKeyDown}>
      <button ref={trigger} type="button" onClick={toggle} aria-label={label} title={label}
        aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined}
        className="flex h-11 w-11 items-center justify-center rounded-control text-studio-muted transition-colors hover:bg-studio-field hover:text-studio-ink md:h-10 md:w-10">
        <MoreHorizontal className="h-4 w-4" aria-hidden />
      </button>
      {open && (
        <div id={id} role="menu" aria-label={label}
          className={`studio-pop absolute right-0 z-20 min-w-[13rem] rounded-control border border-studio-line bg-studio-panel p-1 shadow-overlay ${up ? 'bottom-full mb-1' : 'top-full mt-1'}`}>
          {items.map(i => {
            const Icon = i.icon;
            return (
              <button key={i.label} type="button" role="menuitem" tabIndex={-1}
                onClick={() => { close(); i.onSelect(); }}
                className={`flex min-h-[44px] w-full items-center gap-2 whitespace-nowrap rounded-control px-3 text-left text-sm outline-offset-[-2px] hover:bg-studio-field focus:bg-studio-field md:min-h-[36px] ${i.danger ? 'text-studio-danger' : 'text-studio-ink'}`}>
                {Icon && <Icon className="h-4 w-4" aria-hidden />} {i.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
