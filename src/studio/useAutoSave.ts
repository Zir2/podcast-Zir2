import { useCallback, useEffect, useRef, useState } from 'react';

export type SaveState = 'gespeichert' | 'ungespeichert' | 'speichert' | 'fehler';

const keyOf = (v: unknown) => JSON.stringify(v);
const messageOf = (e: unknown) =>
  e && typeof e === 'object' && 'message' in e ? String((e as { message: string }).message) : 'Speichern fehlgeschlagen';

/**
 * Speichert einen Wert automatisch, sobald er sich vom gespeicherten Stand unterscheidet:
 * kurz nach der letzten Eingabe, beim Verlassen der Seite bzw. des Schritts sofort.
 * Solange etwas offen ist, warnt der Browser beim Schließen des Tabs.
 *
 * `saved` ist der Stand aus der Datenbank. Ändert er sich von außen (z. B. KI-Antwort übernommen)
 * und stimmt mit `value` überein, wird nichts gespeichert.
 */
export function useAutoSave<T>(value: T, saved: T, save: (v: T) => Promise<void>, delay = 800) {
  const valueKey = keyOf(value);
  const savedKey = keyOf(saved);
  const [state, setState] = useState<SaveState>('gespeichert');
  const [error, setError] = useState<string | null>(null);

  const valueRef = useRef(value);
  const saveRef = useRef(save);
  const lastSaved = useRef(savedKey);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());
  valueRef.current = value;
  saveRef.current = save;

  // Neuer Stand aus der Datenbank gilt als gespeichert
  useEffect(() => { lastSaved.current = savedKey; }, [savedKey]);

  const flush = useCallback(() => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    // nacheinander speichern, nie zwei Anfragen gleichzeitig
    queue.current = queue.current.then(async () => {
      const v = valueRef.current;
      const k = keyOf(v);
      if (k === lastSaved.current) return;
      setState('speichert');
      try {
        await saveRef.current(v);
        lastSaved.current = k;
        setError(null);
        setState(keyOf(valueRef.current) === k ? 'gespeichert' : 'ungespeichert');
      } catch (e) {
        setError(messageOf(e));
        setState('fehler');
      }
    });
    return queue.current;
  }, []);

  useEffect(() => {
    if (valueKey === lastSaved.current) {
      setState(s => (s === 'fehler' ? s : 'gespeichert'));
      return;
    }
    setState('ungespeichert');
    timer.current = setTimeout(() => { void flush(); }, delay);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [valueKey, savedKey, delay, flush]);

  // Tab schließen mit offenen Änderungen: Browser fragt nach
  useEffect(() => {
    if (state !== 'ungespeichert' && state !== 'speichert' && state !== 'fehler') return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [state]);

  // Schritt oder Seite wechseln: Offenes sofort speichern
  useEffect(() => () => {
    if (keyOf(valueRef.current) !== lastSaved.current) void saveRef.current(valueRef.current).catch(() => undefined);
  }, []);

  return { state, error, flush };
}
