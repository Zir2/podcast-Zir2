import { useEffect, useState } from 'react';
import { Bot, Check, ClipboardCopy, Loader2, Save, Sparkles } from 'lucide-react';
import { AiSettings, completeLocalRun, executeOnServer, localPromptText, reloadRun, StudioRun } from './ai';

const btn = 'inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium disabled:opacity-50';

interface Props {
  /** Beschriftung des Hauptknopfs, z. B. „Leitfaden mit KI erstellen“ */
  label: string;
  settings: AiSettings | null;
  spent: number;
  disabled?: boolean;
  /** Warum der Knopf gesperrt ist (wird angezeigt) */
  disabledHint?: string;
  /** Offener Kopieren-und-Einfügen-Auftrag aus einer früheren Sitzung */
  openLocalRun?: StudioRun | null;
  create: (mode: 'server' | 'lokal') => Promise<StudioRun>;
  apply: (done: StudioRun) => Promise<void>;
  onError: (msg: string | null) => void;
  onSpentChanged?: () => void;
}

function errorText(e: unknown) {
  return e && typeof e === 'object' && 'message' in e ? String((e as { message: string }).message) : 'Unbekannter Fehler';
}

/**
 * Ein Knopf für jede KI-Funktion. Mit eingerichtetem Server (Modell gewählt, Limit nicht erreicht)
 * arbeitet er dort; sonst über Kopieren und Einfügen in Claude, ChatGPT, Gemini o. ä..
 */
export default function RunControls(p: Props) {
  const [busy, setBusy] = useState(false);
  const [localRun, setLocalRun] = useState<StudioRun | null>(p.openLocalRun ?? null);
  const [pasted, setPasted] = useState('');
  const [copied, setCopied] = useState(false);
  useEffect(() => { if (p.openLocalRun) setLocalRun(p.openLocalRun); }, [p.openLocalRun]);

  const limitReached = p.settings ? p.spent >= Number(p.settings.monthly_limit_usd) : false;
  const serverReady = !!p.settings?.model && !limitReached;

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
  const viaServer = () => go(async () => { await p.apply(await executeOnServer(await p.create('server'))); p.onSpentChanged?.(); });
  const viaChat = () => go(async () => { const r = await p.create('lokal'); setLocalRun(r); setPasted(''); await copy(r); });

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-3">
        <button disabled={busy || p.disabled} onClick={serverReady ? viaServer : viaChat}
          className={`${btn} bg-cyan-500 text-slate-900 hover:bg-cyan-400`}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />} {p.label}
        </button>
        {serverReady && !localRun && (
          <button disabled={busy || p.disabled} onClick={viaChat} className="text-xs text-slate-400 hover:text-white underline-offset-2 hover:underline">
            oder ohne Server: kopieren und einfügen
          </button>
        )}
        {p.disabled && p.disabledHint && <span className="text-xs text-slate-400">{p.disabledHint}</span>}
      </div>
      {limitReached && <p className="text-xs text-amber-200">Monatslimit für die KI erreicht. Kopieren und Einfügen geht weiterhin.</p>}
      {localRun && (
        <div className="rounded-xl border border-cyan-400/40 bg-cyan-400/5 p-3 space-y-2">
          <p className="text-sm text-slate-200">
            {copied ? <Check className="inline h-4 w-4 text-emerald-400 mr-1" /> : null}
            Der Auftrag ist in der Zwischenablage. So geht es weiter:
          </p>
          <ol className="list-decimal pl-5 text-sm text-slate-300 space-y-0.5">
            <li>Claude, ChatGPT oder Gemini öffnen und den Auftrag einfügen (Strg+V).</li>
            <li>Die komplette Antwort kopieren.</li>
            <li>Hier einfügen und „Übernehmen“ klicken.</li>
          </ol>
          <textarea rows={4} value={pasted} onChange={e => setPasted(e.target.value)} placeholder="Antwort aus dem Chat hier einfügen"
            className="w-full rounded-lg bg-slate-800/80 border border-white/10 px-3 py-2 text-white text-sm focus:outline-none focus:border-cyan-400" />
          <div className="flex flex-wrap items-center gap-3">
            <button disabled={busy || !pasted.trim()}
              onClick={() => go(async () => { await p.apply(await completeLocalRun(localRun, pasted)); setLocalRun(null); setPasted(''); })}
              className={`${btn} bg-cyan-500 text-slate-900 hover:bg-cyan-400`}><Save className="h-4 w-4" /> Übernehmen</button>
            <button onClick={() => copy(localRun)} className="inline-flex items-center gap-1 text-xs text-cyan-300 hover:underline">
              <ClipboardCopy className="h-3 w-3" /> Auftrag nochmal kopieren
            </button>
            <button onClick={() => fetchFromConnector(localRun)} disabled={busy} className="inline-flex items-center gap-1 text-xs text-cyan-300 hover:underline">
              <Bot className="h-3 w-3" /> Antwort vom Connector holen
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
