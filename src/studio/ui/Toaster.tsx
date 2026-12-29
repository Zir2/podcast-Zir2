import { useEffect, useState, useSyncExternalStore } from 'react';
import { CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { dismissToast, getToasts, subscribeToasts, Toast } from './toast';

const ICON = { success: CheckCircle2, error: XCircle, info: Info } as const;
const TONE = { success: 'text-studio-ok', error: 'text-studio-danger', info: 'text-studio-accent' } as const;

function Item({ t }: { t: Toast }) {
  const [paused, setPaused] = useState(false);
  const Icon = ICON[t.kind];
  // Fehler bleiben stehen, bis man sie schließt; alles andere geht von selbst
  useEffect(() => {
    if (t.kind === 'error' || paused) return;
    const timer = window.setTimeout(() => dismissToast(t.id), 6000);
    return () => window.clearTimeout(timer);
  }, [t, paused]);

  return (
    <div role={t.kind === 'error' ? 'alert' : undefined}
      onPointerEnter={() => setPaused(true)} onPointerLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}
      className="studio-pop pointer-events-auto flex items-start gap-3 rounded-surface border border-studio-line bg-studio-panel py-3 pl-4 pr-2 text-sm text-studio-ink shadow-overlay">
      <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${TONE[t.kind]}`} aria-hidden />
      <p className="min-w-0 flex-1 py-0.5 leading-5">{t.message}</p>
      <button type="button" onClick={() => dismissToast(t.id)} aria-label="Meldung schließen"
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-studio-muted hover:bg-studio-field hover:text-studio-ink">
        <X className="h-4 w-4" aria-hidden />
      </button>
    </div>
  );
}

export function Toaster() {
  const toasts = useSyncExternalStore(subscribeToasts, getToasts);
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-3 bottom-20 z-50 flex flex-col gap-2 md:inset-x-auto md:bottom-6 md:right-6 md:w-96">
      {toasts.map(t => <Item key={t.id} t={t} />)}
    </div>
  );
}
