import { useState } from 'react';
import { KeyRound, Trash2 } from 'lucide-react';
import { api } from '../api.ts';
import { errorText, fmtDateTime, useLoad } from '../data.ts';
import { CopyButton, ErrorText } from './bits.tsx';
import { btnPrimary, btnSecondary, card, input } from '../ui.ts';
import type { ApiToken } from '../../shared/types.ts';

// Projektschluessel (Spec 2): fuer das Studio oder eine Render-Maschine. Sieht nur
// dieses Projekt und nur Medien, Kampagnen, Captions, Beitraege und Posting-Log.
export function ProjectTokens({ projectId }: { projectId: string }) {
  const list = useLoad<{ tokens: ApiToken[] }>(`/tokens?project_id=${projectId}`);
  const [name, setName] = useState('Studio');
  const [fresh, setFresh] = useState<string | null>(null);
  const [err, setErr] = useState('');

  const create = async () => {
    setErr(''); setFresh(null);
    try {
      const r = await api<{ token: string }>('/tokens', { method: 'POST', body: { name, project_id: projectId } });
      setFresh(r.token);
      list.reload();
    } catch (e) {
      setErr(errorText(e, 'Anlegen fehlgeschlagen.'));
    }
  };

  const remove = async (t: ApiToken) => {
    if (!window.confirm(`Schlüssel „${t.name}“ löschen? Was ihn nutzt (z. B. das Studio), kommt danach nicht mehr in Stella.`)) return;
    setErr('');
    try {
      await api(`/tokens/${t.id}`, { method: 'DELETE' });
      list.reload();
    } catch (e) {
      setErr(errorText(e, 'Löschen fehlgeschlagen.'));
    }
  };

  return (
    <section className={`${card} flex flex-col gap-3`} aria-label="API-Schlüssel">
      <h2 className="font-semibold">API-Schlüssel für dieses Projekt</h2>
      <p className="text-sm text-muted-foreground">
        Für die Übergabe aus dem Studio: Schlüssel anlegen und beim Studio als <code className="font-mono">STELLA_API_KEY</code> eintragen.
        Er gilt nur für dieses Projekt und nur für Medien, Kampagnen, Captions, Beiträge und das Posting-Log.
      </p>
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-sm">Name
          <input className={input} value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
        </label>
        <button type="button" className={btnPrimary} onClick={() => void create()} disabled={!name.trim()}><KeyRound className="h-4 w-4" aria-hidden /> Schlüssel anlegen</button>
      </div>
      {fresh && (
        <div className="rounded-xl border border-border bg-page p-3 flex flex-col gap-2" data-testid="fresh-token">
          <p className="text-sm font-medium">Neuer Schlüssel – nur jetzt sichtbar, gleich kopieren:</p>
          <code className="font-mono text-sm break-all">{fresh}</code>
          <CopyButton text={fresh} label="Schlüssel kopieren" />
        </div>
      )}
      <ErrorText text={err || list.error} />
      {list.data?.tokens.length === 0 && <p className="text-sm text-muted-foreground">Noch kein Schlüssel.</p>}
      {list.data?.tokens.map((t) => (
        <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-page px-3 py-2">
          <span className="text-sm"><strong>{t.name}</strong> <span className="font-mono text-muted-foreground">{t.prefix}…</span></span>
          <span className="text-xs text-muted-foreground">angelegt {fmtDateTime(t.created_at)} · zuletzt benutzt {t.last_used_at ? fmtDateTime(t.last_used_at) : 'nie'}</span>
          <button type="button" className={btnSecondary} onClick={() => void remove(t)} aria-label={`Schlüssel ${t.name} löschen`}><Trash2 className="h-4 w-4" aria-hidden /></button>
        </div>
      ))}
    </section>
  );
}
