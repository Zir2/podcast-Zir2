import { useEffect, useState } from 'react';
import { Bot, Check, ClipboardCopy, Loader2, Save, Sparkles } from 'lucide-react';
import { AiSettings, completeLocalRun, discardLocalRun, executeOnServer, localPromptText, reloadRun, StudioRun } from './ai';
import { buttonClass, linkClass, fieldClass } from './ui/styles';


interface Props {
  /** Beschriftung des Hauptknopfs, z. B. „Leitfaden mit KI erstellen“ */
  label: string;
  settings: AiSettings | null;
  disabled?: boolean;
  /** Warum der Knopf gesperrt ist (wird angezeigt) */
  disabledHint?: string;
  /** Offener Kopieren-und-Einfügen-Auftrag aus einer früheren Sitzung */
  openLocalRun?: StudioRun | null;
  create: (mode: 'server' | 'lokal') => Promise<StudioRun>;
  apply: (done: StudioRun) => Promise<void>;
  onError: (msg: string | null) => void;
}

function errorText(e: unknown) {
  return e && typeof e === 'object' && 'message' in e ? String((e as { message: string }).message) : 'Unbekannter Fehler';
}

/**
 * Ein Knopf für jede KI-Funktion. Mit eingerichtetem Server (ein Modell ist aktiv)
 * arbeitet er dort; sonst über Kopieren und Einfügen in Claude, ChatGPT, Gemini o. ä..
 */
export default function RunControls(p: Props) {
  const [busy, setBusy] = useState(false);
  const [localRun, setLocalRun] = useState<StudioRun | null>(p.openLocalRun ?? null);
  const [pasted, setPasted] = useState('');
  const [copied, setCopied] = useState(false);
  const [show, setShow] = useState(false);
  useEffect(() => { if (p.openLocalRun) setLocalRun(p.openLocalRun); }, [p.openLocalRun]);

  const serverReady = !!p.settings?.model;

  const go = async (fn: () => Promise<void>) => {
    setBusy(true); p.onError(null);
    try { await fn(); } catch (e) { p.onError(errorText(e)); } finally { setBusy(false); }
  };
  const copy = async (r: StudioRun) => {
    await navigator.clipboard.writeText(localPromptText(r.system_prompt, r.prompt));
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };
  const fetchFromConnector = (r: StudioRun) => go(async () => {
    const fresh = await reloadRun(r.id);
    if (!fresh?.result?.trim()) throw new Error('Noch keine Antwort vom Claude-Connector da.');
    setPasted(fresh.result);
  });
  const viaServer = () => go(async () => { await p.apply(await executeOnServer(await p.create('server'))); });
  const viaChat = () => go(async () => { const r = await p.create('lokal'); setLocalRun(r); setPasted(''); setShow(true); await copy(r); });

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-3">
        <button disabled={busy || p.disabled} onClick={serverReady ? viaServer : viaChat}
          className={buttonClass('primary')}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />} {p.label}
        </button>
        {serverReady && !localRun && (
          <button disabled={busy || p.disabled} onClick={viaChat} className={linkClass}>
            Auftrag anzeigen und selbst ausführen
          </button>
        )}
        {p.disabled && p.disabledHint && <span className="text-xs text-studio-muted">{p.disabledHint}</span>}
      </div>
      {localRun && (
        <div className="rounded-surface border border-studio-accent/40 bg-studio-accent/10 p-3 space-y-2">
          <p className="text-sm text-studio-ink">
            {copied ? <Check className="inline h-4 w-4 text-studio-ok mr-1" /> : null}
            Der Auftrag ist in der Zwischenablage. So geht es weiter:
          </p>
          <ol className="list-decimal pl-5 text-sm text-studio-ink space-y-0.5">
            <li>Claude, ChatGPT oder Gemini öffnen und den Auftrag einfügen (Strg+V).</li>
            <li>Die komplette Antwort kopieren.</li>
            <li>Hier einfügen und „Übernehmen“ klicken.</li>
          </ol>
          <button type="button" aria-expanded={show} onClick={() => setShow(v => !v)} className={linkClass}>
            {show ? 'Auftrag ausblenden' : 'Auftrag anzeigen'}
          </button>
          {show && (
            <textarea readOnly rows={12} value={localPromptText(localRun.system_prompt, localRun.prompt)} aria-label="Auftrag an die KI"
              onFocus={e => e.target.select()} className={`${fieldClass} font-mono text-xs`} />
          )}
          <textarea rows={4} value={pasted} onChange={e => setPasted(e.target.value)} placeholder="Antwort aus dem Chat hier einfügen" aria-label="Antwort aus dem Chat"
            className={fieldClass} />
          <div className="flex flex-wrap items-center gap-3">
            <button disabled={busy || !pasted.trim()}
              onClick={() => go(async () => { await p.apply(await completeLocalRun(localRun, pasted)); setLocalRun(null); setPasted(''); })}
              className={buttonClass('primary')}><Save className="h-4 w-4" /> Übernehmen</button>
            <button onClick={() => copy(localRun)} className={linkClass}>
              <ClipboardCopy className="h-3 w-3" /> Auftrag nochmal kopieren
            </button>
            <button onClick={() => fetchFromConnector(localRun)} disabled={busy} className={linkClass}>
              <Bot className="h-3 w-3" /> Antwort vom Connector holen
            </button>
            <button type="button" disabled={busy} onClick={() => go(async () => { await discardLocalRun(localRun); setLocalRun(null); setPasted(''); })}
              className={linkClass}>
              Verwerfen
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
