import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Trash2 } from 'lucide-react';
import { api } from '../lib/api';
import type { FreeModel } from '../../shared/openRouterModels';
import { Badge, Button, Field, Input, Loading, Notice } from './ui';
import { iconButtonClass, sectionTitleClass } from './ui/styles';
import { confirmDialog } from './ui/confirm';
import { toast } from './ui/toast';

interface SavedModel {
  id: string;
  model_id: string;
  label: string;
  context_tokens: number | null;
  is_active: boolean;
}

interface ModelState {
  models: SavedModel[];
  apiKeyConfigured: boolean;
  requestsToday: number;
  dailyLimit: number;
}

const context = (tokens: number | null) => (tokens ? `${Math.round(tokens / 1000)}k Kontext` : 'Kontext unbekannt');
const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Unbekannter Fehler');
const rowClass = 'flex flex-wrap items-center gap-3 border-t border-studio-line py-3';

/** Modellwahl wie in ownlevel: eigene Liste kostenloser Modelle, eines aktiv, der Rest als Ausweiche. */
export default function AiModels() {
  const [data, setData] = useState<ModelState | null>(null);
  const [available, setAvailable] = useState<FreeModel[] | null>(null);
  const [filter, setFilter] = useState('');
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(
    () => api<ModelState>('/admin/studio/ai/models').then(setData).catch((e) => toast(errorText(e), 'error')),
    [],
  );
  useEffect(() => { refresh(); }, [refresh]);

  const run = async (fn: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    try {
      await fn();
      if (done) toast(done);
      await refresh();
    } catch (e) {
      toast(errorText(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  if (!data) return <Loading />;

  const active = data.models.find((m) => m.is_active);
  const known = new Set(data.models.map((m) => m.model_id));
  const needle = filter.trim().toLowerCase();
  const offered = available?.filter((m) => !known.has(m.id) && `${m.name} ${m.id}`.toLowerCase().includes(needle));

  return (
    <div className="space-y-4">
      {!data.apiKeyConfigured && (
        <Notice kind="warning">
          Es ist kein OpenRouter-Schlüssel hinterlegt (<code>OPENROUTER_API_KEY</code> in <code>.env</code> bzw. in Coolify).
          Die KI-Knöpfe kopieren so lange einen Auftrag zum Einfügen in Claude, ChatGPT oder Gemini.
        </Notice>
      )}
      <p className="text-sm text-studio-muted">
        {active ? <>Aktiv: <strong className="text-studio-ink">{active.label}</strong></> : 'Kein Modell aktiv.'}
        {' · '}Heute {data.requestsToday} von {data.dailyLimit} Aufrufen
      </p>

      <ul>
        {data.models.map((m) => (
          <li key={m.id} className={rowClass}>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">{m.label} {m.is_active && <Badge tone="ok">Aktiv</Badge>}</p>
              <p className="break-all text-xs text-studio-muted">{m.model_id} · {context(m.context_tokens)}</p>
            </div>
            {m.is_active ? (
              <Button size="sm" disabled={busy}
                onClick={() => run(() => api('/admin/studio/ai/models/deactivate', { method: 'POST' }), 'Server-KI ausgeschaltet.')}>
                Ausschalten
              </Button>
            ) : (
              <Button size="sm" disabled={busy}
                onClick={() => run(() => api(`/admin/studio/ai/models/${m.id}/activate`, { method: 'POST' }), `Aktiv: ${m.label}`)}>
                Aktivieren
              </Button>
            )}
            <button type="button" className={iconButtonClass(true)} disabled={busy} aria-label={`${m.label} entfernen`}
              onClick={async () => {
                if (await confirmDialog(`„${m.label}“ von der Liste löschen?`)) {
                  await run(() => api(`/admin/studio/ai/models/${m.id}`, { method: 'DELETE' }), 'Modell entfernt.');
                }
              }}>
              <Trash2 className="h-4 w-4" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      {data.models.length > 1 && (
        <p className="text-xs text-studio-muted">Ist das aktive Modell überlastet, springen die anderen der Liste nacheinander ein.</p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-studio-line pt-4">
        <h3 className={sectionTitleClass}>Kostenlose Modelle</h3>
        <Button size="sm" icon={RefreshCw} busy={busy} disabled={!data.apiKeyConfigured}
          onClick={() => run(async () => setAvailable((await api<{ models: FreeModel[] }>('/admin/studio/ai/models/available')).models))}>
          Bei OpenRouter abrufen
        </Button>
      </div>
      <p className="text-xs text-studio-muted">
        Kostenlose Anbieter dürfen Eingaben oft speichern oder zum Training nutzen. Transkripte und Gastnamen gehen dorthin mit.
      </p>
      {offered && (
        <>
          <Field label="Liste filtern" htmlFor="ai-filter" className="max-w-md">
            <Input id="ai-filter" value={filter} onChange={(e) => setFilter(e.target.value)} />
          </Field>
          {offered.length === 0 ? (
            <p className="text-sm text-studio-muted">Kein weiteres kostenloses Modell gefunden.</p>
          ) : (
            <ul className="max-h-96 overflow-y-auto">
              {offered.map((m) => (
                <li key={m.id} className={rowClass}>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{m.name}</p>
                    <p className="break-all text-xs text-studio-muted">{m.id} · {context(m.contextTokens)}</p>
                  </div>
                  <Button size="sm" disabled={busy}
                    onClick={() => run(() => api('/admin/studio/ai/models', { method: 'POST', body: { model_id: m.id, activate: !active } }), `${m.name} hinzugefügt.`)}>
                    Hinzufügen
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
