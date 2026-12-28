import { useEffect, useState } from 'react';
import { Link2 } from 'lucide-react';
import { api } from '../api.ts';
import { errorText, fmtDateTime, useLoad } from '../data.ts';
import { ErrorText } from './bits.tsx';
import { btnPrimary, btnSecondary, card, input } from '../ui.ts';
import { PROMPT_KINDS, PROMPT_KIND_LABELS, type PromptKind, type SavedPrompt } from '../../shared/ai.ts';

// Manueller Weg (Spec 8): Stella baut den Prompt aus Profil und Beitrag, du nutzt ihn
// in deinem Bild-/Video-Werkzeug und traegst den Link zum Ergebnis ein.
// Bild-KI und HeyGen sind bewusst nicht angebunden - keine Attrappe.
export function PromptPanel({ projectId, postId, onResult }: { projectId: string; postId: string; onResult: () => void }) {
  const loaded = useLoad<{ draft: Record<PromptKind, string>; prompts: SavedPrompt[] }>(`/projects/${projectId}/posts/${postId}/prompts`);
  const [kind, setKind] = useState<PromptKind>('video');
  const [textValue, setTextValue] = useState('');
  const [copied, setCopied] = useState<SavedPrompt | null>(null);
  const [url, setUrl] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => { if (loaded.data) setTextValue(loaded.data.draft[kind]); }, [loaded.data, kind]);

  // Kopieren speichert den Prompt (so wie er tatsaechlich benutzt wurde).
  // Erst kopieren: nach einem await erlaubt der Browser die Zwischenablage nicht mehr.
  const copy = async () => {
    setErr(''); setMsg('');
    const clip = navigator.clipboard.writeText(textValue).then(() => true, () => false);
    try {
      const r = await api<{ prompt: SavedPrompt }>(`/projects/${projectId}/posts/${postId}/prompts`, { method: 'POST', body: { kind, text: textValue } });
      setCopied(r.prompt);
      setMsg(await clip
        ? 'Kopiert und gespeichert. Ergebnis erzeugen und unten den Link eintragen.'
        : 'Gespeichert, aber Kopieren ging nicht – bitte den Text oben von Hand markieren.');
      loaded.reload();
    } catch (e) {
      setErr(errorText(e, 'Speichern fehlgeschlagen.'));
    }
  };

  const saveResult = async (promptId: string) => {
    setErr(''); setMsg('');
    try {
      await api(`/projects/${projectId}/posts/${postId}/prompts/${promptId}/result`, { method: 'POST', body: { url } });
      setUrl(''); setCopied(null);
      setMsg('Ergebnis als Medium angelegt und an den Beitrag gehängt.');
      loaded.reload();
      onResult();
    } catch (e) {
      setErr(errorText(e, 'Eintragen fehlgeschlagen.'));
    }
  };

  const open = loaded.data?.prompts.filter((p) => !p.asset_id) ?? [];
  const target = copied ?? open[0] ?? null;

  return (
    <section className={`${card} flex flex-col gap-3`} aria-label="Prompts für Bild und Video">
      <h2 className="text-lg font-semibold">Bild oder Video erzeugen</h2>
      <p className="text-sm text-muted-foreground">
        Prompt kopieren, im eigenen Werkzeug erzeugen (z. B. Midjourney, Runway, CapCut), Ergebnis in Google Drive ablegen und den Link hier eintragen.
        Eine direkte Bild- oder Video-KI ist nicht angebunden.
      </p>
      <div className="flex gap-2" role="group" aria-label="Art">
        {PROMPT_KINDS.map((k) => (
          <button key={k} type="button" className={k === kind ? btnPrimary : btnSecondary} aria-pressed={k === kind} onClick={() => setKind(k)}>
            {PROMPT_KIND_LABELS[k]}
          </button>
        ))}
      </div>
      <ErrorText text={loaded.error} />
      <textarea className={`${input} py-2 font-mono text-sm`} rows={10} value={textValue} onChange={(e) => setTextValue(e.target.value)} aria-label="Prompt" />
      <div className="flex flex-wrap gap-2">
        <button type="button" className={btnPrimary} onClick={() => void copy()} disabled={!textValue.trim()}>Prompt kopieren</button>
        <button type="button" className={btnSecondary} onClick={() => loaded.data && setTextValue(loaded.data.draft[kind])}>Neu aus dem Beitrag bauen</button>
      </div>
      {target && (
        <div className="flex flex-col gap-2 rounded-xl border border-border bg-page p-3">
          <span className="text-sm">Ergebnis zum {PROMPT_KIND_LABELS[target.kind]}-Prompt vom {fmtDateTime(target.created_at)}:</span>
          <div className="flex flex-wrap items-end gap-2">
            <input className={`${input} flex-1 min-w-[16rem]`} type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://drive.google.com/…" aria-label="Link zum Ergebnis" />
            <button type="button" className={btnPrimary} onClick={() => void saveResult(target.id)} disabled={!url.trim()}>
              <Link2 className="h-4 w-4" aria-hidden /> Als Medium eintragen
            </button>
          </div>
        </div>
      )}
      {msg && <p className="text-sm text-success">{msg}</p>}
      <ErrorText text={err} />
      {loaded.data && loaded.data.prompts.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm text-muted-foreground min-h-[44px] flex items-center">Bisherige Prompts ({loaded.data.prompts.length})</summary>
          <ul className="flex flex-col gap-2 mt-2">
            {loaded.data.prompts.map((p) => (
              <li key={p.id} className="rounded-lg bg-page p-2 text-sm">
                <span className="text-muted-foreground">{fmtDateTime(p.created_at)} · {PROMPT_KIND_LABELS[p.kind]} · {p.asset_id ? 'Ergebnis eingetragen' : 'noch ohne Ergebnis'}</span>
                <pre className="whitespace-pre-wrap font-mono text-xs mt-1 max-h-40 overflow-auto">{p.text}</pre>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
