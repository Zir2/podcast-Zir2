import { useEffect, useRef, useSyncExternalStore } from 'react';
import { answerConfirm, getConfirm, subscribeConfirm } from './confirm';
import { buttonClass } from './styles';

/** Natives <dialog>: Fokus bleibt darin, Escape bricht ab. */
export function ConfirmHost() {
  const request = useSyncExternalStore(subscribeConfirm, getConfirm);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (request && !dialog.current?.open) dialog.current?.showModal();
    if (!request) dialog.current?.close();
  }, [request]);

  return (
    <dialog ref={dialog} aria-label="Rückfrage" onCancel={e => { e.preventDefault(); answerConfirm(false); }}
      className="w-[min(28rem,calc(100vw-2rem))] rounded-surface border border-studio-line bg-studio-panel p-6 text-studio-ink shadow-overlay backdrop:bg-black/40">
      <p className="text-base">{request?.message}</p>
      <div className="mt-6 flex justify-end gap-2">
        <button type="button" autoFocus className={buttonClass('secondary')} onClick={() => answerConfirm(false)}>Abbrechen</button>
        <button type="button" className={buttonClass(request?.destructive ? 'destroy' : 'primary')} onClick={() => answerConfirm(true)}>{request?.action}</button>
      </div>
    </dialog>
  );
}
