export type ToastKind = 'success' | 'error' | 'info';
export interface Toast { id: number; kind: ToastKind; message: string }

let list: Toast[] = [];
let next = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(l => l());

export const subscribeToasts = (l: () => void) => {
  listeners.add(l);
  return () => { listeners.delete(l); };
};
export const getToasts = () => list;

export function dismissToast(id: number) {
  list = list.filter(t => t.id !== id);
  emit();
}

/** Kurze Rückmeldung unten rechts. Dieselbe Meldung erscheint nicht doppelt. */
export function toast(message: string, kind: ToastKind = 'success') {
  list = [...list.filter(t => t.message !== message), { id: ++next, kind, message }].slice(-4);
  emit();
}
