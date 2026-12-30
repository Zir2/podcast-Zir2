import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Trash2 } from 'lucide-react';
import { api } from '../lib/api';
import type { FreeModel, PaidModel } from '../../shared/openRouterModels';
import { Badge, Button, Field, Input, Loading, Notice } from './ui';
import { iconButtonClass, sectionTitleClass } from './ui/styles';
import { confirmDialog } from './ui/confirm';
import { toast } from './ui/toast';

interface SavedModel {
  id: string;
  model_id: string;
  label: string;
  context_tokens: number | null;
  paid: boolean;
  is_active: boolean;
}

interface ModelState {
  models: SavedModel[];
  apiKeyConfigured: boolean;
  requestsToday: number;
  dailyLimit: number;
  month: { cost: number; limit: number };
}

const context = (tokens: number | null) => (tokens ? `${Math.round(tokens / 1000)}k Kontext` : 'Kontext unbekannt');
const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Unbekannter Fehler');
const rowClass = 'flex flex-wrap items-center gap-3 border-t border-studio-line py-3';
const usd = (value: number) => `${value.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD`;
const price = (m: PaidModel) => `${usd(m.inputPerMillion)} je Mio. Token Eingabe, ${usd(m.outputPerMillion)} Antwort`;

/** Modellwahl wie in ownlevel: eigene Liste, eines aktiv, die kostenlosen als Ausweiche. */
export default function AiModels() {
  const [data, setData] = useState<ModelState | null>(null);
  const [available, setAvailable] = useState<{ models: FreeModel[]; paid: PaidModel[] } | null>(null);
  const [limit, setLimit] = useState<string | null>(null);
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
  // Ohne Suchwort nur die kostenlosen, mit Suchwort auch die kostenpflichtigen
  const matches = (m: FreeModel) => !known.has(m.id) && `${m.name} ${m.id}`.toLowerCase().includes(needle);
  const offered: (FreeModel | PaidModel)[] | undefined =
    available ? [...available.models.filter(matches), ...(needle ? available.paid.filter(matches) : [])] : undefined;

  const load = () =>
    run(async () => setAvailable(await api<{ models: FreeModel[]; paid: PaidModel[] }>('/admin/studio/ai/models/available')));

  const add = async (m: FreeModel | PaidModel) => {
    const costs = 'inputPerMillion' in m;
    if (costs && !(await confirmDialog(
      `„${m.name}“ kostet Geld: ${price(m)}. Abgerechnet wird über euer OpenRouter-Guthaben, höchstens bis zum Monatslimit von ${usd(data.month.limit)}.`,
      'Kosten akzeptieren',
    ))) return;
    await run(() => api('/admin/studio/ai/models', { method: 'POST', body: { model_id: m.id, activate: !active, accept_cost: costs } }), `${m.name} hinzugefügt.`);
  };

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
              <p className="text-sm font-medium">{m.label} {m.is_active && <Badge tone="ok">Aktiv</Badge>} {m.paid && <Badge tone="wait">Kostenpflichtig</Badge>}</p>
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
        <p className="text-xs text-studio-muted">Ist das aktive Modell überlastet, springen die kostenlosen der Liste nacheinander ein, nie ein kostenpflichtiges.</p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-studio-line pt-4">
        <h3 className={sectionTitleClass}>Modell hinzufügen</h3>
        <Button size="sm" icon={RefreshCw} busy={busy} disabled={!data.apiKeyConfigured} onClick={load}>
          Bei OpenRouter abrufen
        </Button>
      </div>
      <p className="text-xs text-studio-muted">
        Kostenlose Anbieter dürfen Eingaben oft speichern oder zum Training nutzen. Transkripte und Gastnamen gehen dorthin mit.
      </p>
      {data.apiKeyConfigured && (
        <Field label="Nach Namen suchen (auch kostenpflichtige)" htmlFor="ai-filter" className="max-w-md">
          <Input id="ai-filter" value={filter} onChange={(e) => setFilter(e.target.value)}
            onFocus={() => { if (!available && !busy) load(); }} />
        </Field>
      )}
      {offered && (
        <>
          {offered.length === 0 ? (
            <p className="text-sm text-studio-muted">Kein weiteres Modell gefunden.</p>
          ) : (
            <ul className="max-h-96 overflow-y-auto">
              {offered.slice(0, 50).map((m) => (
                <li key={m.id} className={rowClass}>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{m.name} {'inputPerMillion' in m ? <Badge tone="wait">Kostenpflichtig</Badge> : <Badge tone="ok">Kostenlos</Badge>}</p>
                    <p className="break-all text-xs text-studio-muted">{m.id} · {context(m.contextTokens)}</p>
                    {'inputPerMillion' in m && <p className="text-xs text-studio-muted">{price(m)}</p>}
                  </div>
                  <Button size="sm" disabled={busy} onClick={() => add(m)}>
                    Hinzufügen
                  </Button>
                </li>
              ))}
            </ul>
          )}
          {offered.length > 50 && <p className="text-xs text-studio-muted">{offered.length} Treffer, angezeigt werden 50. Suche genauer.</p>}
        </>
      )}

      <form className="flex flex-wrap items-end gap-3 border-t border-studio-line pt-4"
        onSubmit={(e) => {
          e.preventDefault();
          const value = Number((limit ?? '').replace(',', '.'));
          run(async () => {
            await api('/admin/studio/ai/models/limit', { method: 'POST', body: { monthly_limit_usd: value } });
            setLimit(null);
          }, 'Monatslimit gespeichert.');
        }}>
        <Field label="Monatslimit für kostenpflichtige KI (USD)" htmlFor="ai-limit" hint={`Diesen Monat verbraucht: ${usd(data.month.cost)}`}>
          <Input id="ai-limit" inputMode="decimal" value={limit ?? String(data.month.limit)} onChange={(e) => setLimit(e.target.value)} />
        </Field>
        <Button type="submit" disabled={busy || limit === null || limit.trim() === ''}>Speichern</Button>
      </form>
    </div>
  );
}
