import { AlertTriangle, Check, Loader2 } from 'lucide-react';
import { useAutoSave, type SaveState } from './useAutoSave';

/** Kleine Anzeige „Speichert…“ / „Gespeichert“ / Fehler neben den Feldern. */
export function SaveStatus({ state, error, className = '' }: { state: SaveState; error: string | null; className?: string }) {
  if (state === 'fehler') {
    return (
      <span className={`inline-flex items-center gap-1 text-xs text-studio-danger ${className}`} role="alert">
        <AlertTriangle className="h-3.5 w-3.5" /> Nicht gespeichert: {error}
      </span>
    );
  }
  if (state === 'speichert' || state === 'ungespeichert') {
    return (
      <span className={`inline-flex items-center gap-1 text-xs text-studio-muted ${className}`} aria-live="polite">
        <Loader2 className="h-3.5 w-3.5 animate-spin" /> Speichert …
      </span>
    );
  }
  return (
    <span className={`inline-flex items-center gap-1 text-xs text-studio-ok ${className}`} aria-live="polite">
      <Check className="h-3.5 w-3.5" /> Gespeichert
    </span>
  );
}

/** Hängt das automatische Speichern an einen Wert, dessen Zustand woanders liegt, und zeigt den Status. */
export function AutoSave<T>({ value, saved, save, className }: {
  value: T;
  saved: T;
  save: (v: T) => Promise<void>;
  className?: string;
}) {
  const { state, error } = useAutoSave(value, saved, save);
  return <SaveStatus state={state} error={error} className={className} />;
}
