export interface ConfirmRequest {
  message: string;
  action: string;
  destructive: boolean;
  resolve: (ok: boolean) => void;
}

let current: ConfirmRequest | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(l => l());

export const subscribeConfirm = (l: () => void) => {
  listeners.add(l);
  return () => { listeners.delete(l); };
};
export const getConfirm = () => current;

export function answerConfirm(ok: boolean) {
  const open = current;
  current = null;
  emit();
  open?.resolve(ok);
}

/** Rückfrage vor Löschen und Ersetzen, statt des Browser-Fensters. action beschriftet den Knopf. */
export function confirmDialog(message: string, action = 'Löschen'): Promise<boolean> {
  current?.resolve(false);
  return new Promise(resolve => {
    current = { message, action, destructive: action === 'Löschen', resolve };
    emit();
  });
}
