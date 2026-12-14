import { useEffect, useState } from 'react';
import { Check, ClipboardCopy, Laptop, Loader2, Save, Server } from 'lucide-react';
import { AiSettings, completeLocalRun, executeOnServer, localPromptText, StudioRun } from './ai';

const btn = 'inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium disabled:opacity-50';

interface Props {
  label: string;
  settings: AiSettings | null;
  spent: number;
  disabled?: boolean;
  /** Offener lokaler Auftrag aus einer früheren Sitzung, falls vorhanden */
  openLocalRun?: StudioRun | null;
  create: (mode: 'server' | 'lokal') => Promise<StudioRun>;
  apply: (done: StudioRun) => Promise<void>;
  onError: (msg: string | null) => void;
  onSpentChanged?: () => void;
}

function errorText(e: unknown) {
  return e && typeof e === 'object' && 'message' in e ? String((e as { message: string }).message) : 'Unbekannter Fehler';
}

/** Server- oder lokaler Modus für einen KI-Auftrag, einheitlich für alle Bausteine. */
export default function RunControls(p: Props) {
  const [busy, setBusy] = useState(false);
  const [localRun, setLocalRun] = useState<StudioRun | null>(p.openLocalRun ?? null);
  const [pasted, setPasted] = useState('');
  const [copied, setCopied] = useState(false);
  useEffect(() => { if (p.openLocalRun) setLocalRun(p.openLocalRun); }, [p.openLocalRun]);

  const go = async (fn: () => Promise<void>) => {
    setBusy(true); p.onError(null);
    try { await fn(); } catch (e) { p.onError(errorText(e)); } finally { setBusy(false); }
  };
  const copy = async (r: StudioRun) => {
    await navigator.clipboard.writeText(localPromptText(r.system_prompt, r.prompt));
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };
  const limitReached = p.settings ? p.spent >= Number(p.settings.monthly_limit_usd) : false;

  return (
    <div className="flex flex-wrap items-start gap-3">
      <button disabled={busy || p.disabled || !p.settings?.model || limitReached}
        title={!p.settings?.model ? 'Erst in den Einstellungen ein Modell wählen' : limitReached ? 'Monatslimit erreicht' : ''}
        onClick={() => go(async () => { await p.apply(await executeOnServer(await p.create('server'))); p.onSpentChanged?.(); })}
        className={`${btn} bg-cyan-500 text-slate-900 hover:bg-cyan-400`}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Server className="h-4 w-4" />} {p.label}
      </button>
      <button disabled={busy || p.disabled}
        onClick={() => go(async () => { const r = await p.create('lokal'); setLocalRun(r); setPasted(''); await copy(r); })}
        className={`${btn} border border-white/15 text-slate-200 hover:bg-white/5`}>
        {copied ? <Check className="h-4 w-4 text-emerald-400" /> : <Laptop className="h-4 w-4" />}
        Lokal: Prompt kopieren
      </button>
      {localRun && (
        <div className="basis-full space-y-2">
          <button onClick={() => copy(localRun)} className="inline-flex items-center gap-1 text-xs text-cyan-300 hover:underline">
            <ClipboardCopy className="h-3 w-3" /> Prompt erneut kopieren
          </button>
          <textarea rows={4} value={pasted} onChange={e => setPasted(e.target.value)} placeholder="Antwort aus dem Chat hier einfügen"
            className="w-full rounded-lg bg-slate-800/80 border border-white/10 px-3 py-2 text-white text-sm focus:outline-none focus:border-cyan-400" />
          <button disabled={busy || !pasted.trim()}
            onClick={() => go(async () => { await p.apply(await completeLocalRun(localRun, pasted)); setLocalRun(null); setPasted(''); })}
            className={`${btn} bg-cyan-500 text-slate-900 hover:bg-cyan-400`}><Save className="h-4 w-4" /> Ergebnis übernehmen</button>
        </div>
      )}
    </div>
  );
}
