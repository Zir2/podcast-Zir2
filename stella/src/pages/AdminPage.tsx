import { useEffect, useState, type FormEvent } from 'react';
import { KeyRound, Plus, Save, Trash2 } from 'lucide-react';
import { api } from '../api.ts';
import { errorText, fmtDateTime, useLoad } from '../data.ts';
import { useAiStatus } from '../aiData.ts';
import { CopyButton, ErrorText } from '../components/bits.tsx';
import { btnPrimary, btnSecondary, card, input } from '../ui.ts';
import { fmtUsd, type ModelProfile } from '../../shared/ai.ts';
import type { ApiToken } from '../../shared/types.ts';

interface Usage {
  month_cost_usd: number;
  monthly_limit_usd: number;
  months: { month: string; calls: number; failed: number; cost_usd: string }[];
  projects: { project_id: string | null; project_name: string | null; calls: number; cost_usd: string }[];
  recent: { id: string; created_at: string; kind: string; model: string; tokens_in: number | null; tokens_out: number | null; cost_usd: string | null; ok: boolean; project_name: string | null }[];
}

interface AuditEvent {
  id: string;
  created_at: string;
  via: string;
  action: string;
  entity: string;
  entity_id: string | null;
  data: Record<string, unknown> | null;
  email: string | null;
}

const KIND_LABELS: Record<string, string> = { campaign_ideas: 'Kampagnen-Ideen', campaign_posts: 'Beitragsvorschläge' };
const VIA_LABELS: Record<string, string> = { session: 'Browser', token: 'Schlüssel', cli: 'Kommandozeile' };
const ACTION_LABELS: Record<string, string> = {
  create: 'angelegt', update: 'geändert', delete: 'gelöscht', replace: 'ersetzt', attach: 'angehängt',
  detach: 'abgehängt', generate: 'gestartet', sso_login: 'Anmeldung über den Admin',
};
const ENTITY_LABELS: Record<string, string> = {
  project: 'Projekt', channel: 'Kanal', campaign: 'Kampagne', post: 'Beitrag', asset: 'Medium', caption: 'Caption',
  post_asset: 'Medium am Beitrag', publication: 'Posting-Log', api_token: 'Schlüssel', prompt: 'Prompt',
  generation_job: 'KI-Auftrag', insight: 'Insights', model_profile: 'Modellprofil', ai_settings: 'KI-Einstellungen',
  session: 'Sitzung', persona_profiles: 'Persona', visual_dnas: 'Visual-DNA', brand_profiles: 'Marke', brand_visuals: 'Markenbild',
};

// Admin (Etappe 5): KI-Einstellungen und Nutzung, Modellprofile, Schlüssel, Protokoll.
export function AdminPage() {
  return (
    <div className="flex flex-col gap-6 max-w-5xl">
      <h1 className="text-2xl font-semibold">Admin</h1>
      <AiSettings />
      <ModelProfiles />
      <AllTokens />
      <AuditLog />
    </div>
  );
}

function AiSettings() {
  const { status, reload: reloadStatus } = useAiStatus();
  const settings = useLoad<{ settings: { default_model: string; monthly_limit_usd: number }; env_model: string }>('/admin/settings');
  const models = useLoad<{ models: ModelProfile[] }>('/admin/models');
  const usage = useLoad<Usage>('/admin/usage');
  const [model, setModel] = useState('');
  const [limit, setLimit] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    if (settings.data) {
      setModel(settings.data.settings.default_model);
      setLimit(String(settings.data.settings.monthly_limit_usd));
    }
  }, [settings.data]);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setErr(''); setMsg('');
    try {
      await api('/admin/settings', { method: 'PUT', body: { default_model: model, monthly_limit_usd: limit } });
      setMsg('Gespeichert.');
      reloadStatus(); usage.reload();
    } catch (ex) {
      setErr(errorText(ex, 'Speichern fehlgeschlagen.'));
    }
  };

  const u = usage.data;
  const share = u && u.monthly_limit_usd > 0 ? Math.min(100, (u.month_cost_usd / u.monthly_limit_usd) * 100) : 0;

  return (
    <section className={`${card} flex flex-col gap-4`} aria-label="KI und Nutzung">
      <h2 className="text-lg font-semibold">KI und Nutzung</h2>
      {status && (
        <ul className="text-sm flex flex-col gap-1">
          <li>OpenRouter: {status.openrouter ? <strong className="text-success">eingerichtet</strong> : <strong>nicht eingerichtet</strong>}
            {!status.openrouter && <span className="text-muted-foreground"> – <code className="font-mono">OPENROUTER_API_KEY</code> bei Stella setzen (lokal <code className="font-mono">stella/.env</code>, sonst Coolify).</span>}
          </li>
          <li>Bild-KI: <strong>nicht angebunden</strong> <span className="text-muted-foreground">– Bilder über die Prompts am Beitrag erzeugen.</span></li>
          <li>Video-KI (HeyGen): <strong>nicht angebunden</strong> <span className="text-muted-foreground">– Videos über die Prompts am Beitrag erzeugen.</span></li>
        </ul>
      )}
      {u && (
        <div className="flex flex-col gap-1">
          <p className="text-sm">Diesen Monat: <strong className="font-mono">{fmtUsd(u.month_cost_usd)}</strong> von <span className="font-mono">{fmtUsd(u.monthly_limit_usd)}</span></p>
          <div className="h-2 rounded-full bg-muted overflow-hidden" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share)} aria-label="Anteil der Monatsgrenze">
            <div className={`h-full ${share >= 100 ? 'bg-danger' : 'bg-primary'}`} style={{ width: `${share}%` }} />
          </div>
        </div>
      )}
      <form onSubmit={save} className="grid gap-3 sm:grid-cols-[1fr_12rem_auto] items-end">
        <label className="flex flex-col gap-1 text-sm">Standardmodell (OpenRouter-Kennung)
          <input className={`${input} font-mono`} list="model-profiles" value={model} maxLength={200} onChange={(e) => setModel(e.target.value)}
            placeholder={settings.data?.env_model ? `leer = ${settings.data.env_model} (OPENROUTER_MODEL)` : 'z. B. openai/gpt-4o-mini'} />
          <datalist id="model-profiles">
            {models.data?.models.map((m) => <option key={m.id} value={m.model}>{m.name}</option>)}
          </datalist>
        </label>
        <label className="flex flex-col gap-1 text-sm">Monatsgrenze (USD)
          <input className={`${input} font-mono`} inputMode="decimal" value={limit} onChange={(e) => setLimit(e.target.value)} />
        </label>
        <button type="submit" className={btnPrimary}><Save className="h-4 w-4" aria-hidden /> Speichern</button>
      </form>
      <p className="text-xs text-muted-foreground">Ein Projekt kann in seinen Einstellungen ein eigenes Modell wählen. 0 USD schaltet KI-Vorschläge ab.</p>
      {msg && <p className="text-sm text-success">{msg}</p>}
      <ErrorText text={err || settings.error || usage.error} />

      {u && u.months.length > 0 && (
        <div className="overflow-x-auto">
          <h3 className="font-medium mb-1">Letzte Monate</h3>
          <table className="w-full text-sm">
            <thead><tr className="text-left text-muted-foreground"><th className="py-1 pr-3 font-medium">Monat</th><th className="py-1 pr-3 font-medium text-right">Aufrufe</th><th className="py-1 pr-3 font-medium text-right">davon Fehler</th><th className="py-1 font-medium text-right">Kosten</th></tr></thead>
            <tbody>
              {u.months.map((m) => (
                <tr key={m.month} className="border-t border-border"><td className="py-1 pr-3 font-mono">{m.month}</td><td className="py-1 pr-3 text-right font-mono">{m.calls}</td><td className="py-1 pr-3 text-right font-mono">{m.failed}</td><td className="py-1 text-right font-mono">{fmtUsd(m.cost_usd)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {u && u.projects.length > 0 && (
        <p className="text-sm">Je Projekt diesen Monat: {u.projects.map((p) => `${p.project_name ?? 'gelöschtes Projekt'} ${fmtUsd(p.cost_usd)} (${p.calls}×)`).join(' · ')}</p>
      )}
      {u && u.recent.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm text-muted-foreground min-h-[44px] flex items-center">Letzte Aufrufe ({u.recent.length})</summary>
          <ul className="flex flex-col gap-1 mt-1 text-sm">
            {u.recent.map((r) => (
              <li key={r.id} className={`rounded-lg bg-page px-3 py-2 ${r.ok ? '' : 'text-danger'}`}>
                {fmtDateTime(r.created_at)} · {KIND_LABELS[r.kind] ?? r.kind} · {r.project_name ?? '–'} · <span className="font-mono">{r.model}</span> · {r.ok ? `${fmtUsd(r.cost_usd)}${r.tokens_in !== null ? `, ${r.tokens_in}+${r.tokens_out ?? 0} Tokens` : ''}` : 'fehlgeschlagen'}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function ModelProfiles() {
  const list = useLoad<{ models: ModelProfile[] }>('/admin/models');
  const [name, setName] = useState('');
  const [model, setModel] = useState('');
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');

  const add = async (e: FormEvent) => {
    e.preventDefault();
    setErr('');
    try {
      await api('/admin/models', { method: 'POST', body: { name, model, note } });
      setName(''); setModel(''); setNote('');
      list.reload();
    } catch (ex) {
      setErr(errorText(ex, 'Anlegen fehlgeschlagen.'));
    }
  };

  const remove = async (m: ModelProfile) => {
    if (!window.confirm(`Modellprofil „${m.name}“ löschen? Projekte, die das Modell eingetragen haben, behalten es.`)) return;
    try {
      await api(`/admin/models/${m.id}`, { method: 'DELETE' });
      list.reload();
    } catch (ex) {
      setErr(errorText(ex, 'Löschen fehlgeschlagen.'));
    }
  };

  return (
    <section className={`${card} flex flex-col gap-3`} aria-label="Modellprofile">
      <h2 className="text-lg font-semibold">Modellprofile</h2>
      <p className="text-sm text-muted-foreground">Die Auswahlliste für Standard- und Projektmodell. Kennungen wie bei OpenRouter, z. B. <code className="font-mono">openai/gpt-4o-mini</code>.</p>
      {list.data?.models.length === 0 && <p className="text-sm text-muted-foreground">Noch kein Profil.</p>}
      {list.data?.models.map((m) => (
        <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-page px-3 py-2">
          <span className="text-sm"><strong>{m.name}</strong> <span className="font-mono text-muted-foreground">{m.model}</span>{m.note && <span className="text-muted-foreground"> – {m.note}</span>}</span>
          <button type="button" className={btnSecondary} onClick={() => void remove(m)} aria-label={`Modellprofil ${m.name} löschen`}><Trash2 className="h-4 w-4" aria-hidden /></button>
        </div>
      ))}
      <form onSubmit={add} className="grid gap-2 sm:grid-cols-[10rem_1fr_1fr_auto] items-end">
        <label className="flex flex-col gap-1 text-sm">Name
          <input className={input} required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder="Schnell" />
        </label>
        <label className="flex flex-col gap-1 text-sm">Modell
          <input className={`${input} font-mono`} required maxLength={200} value={model} onChange={(e) => setModel(e.target.value)} placeholder="openai/gpt-4o-mini" />
        </label>
        <label className="flex flex-col gap-1 text-sm">Notiz
          <input className={input} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="günstig, für Entwürfe" />
        </label>
        <button type="submit" className={btnPrimary}><Plus className="h-4 w-4" aria-hidden /> Hinzufügen</button>
      </form>
      <ErrorText text={err || list.error} />
    </section>
  );
}

// Alle Schluessel. Besitzerweite Schluessel (fuer den Claude-Connector) nur hier.
function AllTokens() {
  const list = useLoad<{ tokens: ApiToken[] }>('/tokens');
  const [name, setName] = useState('Claude-Connector');
  const [fresh, setFresh] = useState<string | null>(null);
  const [err, setErr] = useState('');

  const create = async () => {
    setErr(''); setFresh(null);
    if (!window.confirm('Ein besitzerweiter Schlüssel ist so mächtig wie das Passwort (alle Projekte). Für Render-Maschinen lieber einen Projektschlüssel in den Projekt-Einstellungen anlegen. Trotzdem anlegen?')) return;
    try {
      const r = await api<{ token: string }>('/tokens', { method: 'POST', body: { name, project_id: null } });
      setFresh(r.token);
      list.reload();
    } catch (ex) {
      setErr(errorText(ex, 'Anlegen fehlgeschlagen.'));
    }
  };

  const remove = async (t: ApiToken) => {
    if (!window.confirm(`Schlüssel „${t.name}“ löschen? Was ihn nutzt, kommt danach nicht mehr in Stella.`)) return;
    try {
      await api(`/tokens/${t.id}`, { method: 'DELETE' });
      list.reload();
    } catch (ex) {
      setErr(errorText(ex, 'Löschen fehlgeschlagen.'));
    }
  };

  return (
    <section className={`${card} flex flex-col gap-3`} aria-label="Alle API-Schlüssel">
      <h2 className="text-lg font-semibold">API-Schlüssel</h2>
      <p className="text-sm text-muted-foreground">Alle Schlüssel. Projektschlüssel (z. B. fürs Studio) legst du in den Projekt-Einstellungen an; hier nur besitzerweite, etwa für den Claude-Connector <code className="font-mono">stella</code>.</p>
      {list.data?.tokens.length === 0 && <p className="text-sm text-muted-foreground">Noch kein Schlüssel.</p>}
      {list.data?.tokens.map((t) => (
        <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-page px-3 py-2">
          <span className="text-sm"><strong>{t.name}</strong> <span className="font-mono text-muted-foreground">{t.prefix}…</span> · {t.project_name ? `nur Projekt „${t.project_name}“` : <strong>alle Projekte</strong>}</span>
          <span className="text-xs text-muted-foreground">zuletzt benutzt {t.last_used_at ? fmtDateTime(t.last_used_at) : 'nie'}</span>
          <button type="button" className={btnSecondary} onClick={() => void remove(t)} aria-label={`Schlüssel ${t.name} löschen`}><Trash2 className="h-4 w-4" aria-hidden /></button>
        </div>
      ))}
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-sm">Name
          <input className={input} value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
        </label>
        <button type="button" className={btnSecondary} onClick={() => void create()} disabled={!name.trim()}><KeyRound className="h-4 w-4" aria-hidden /> Besitzerweiten Schlüssel anlegen</button>
      </div>
      {fresh && (
        <div className="rounded-xl border border-border bg-page p-3 flex flex-col gap-2">
          <p className="text-sm font-medium">Neuer Schlüssel – nur jetzt sichtbar, gleich kopieren:</p>
          <code className="font-mono text-sm break-all">{fresh}</code>
          <CopyButton text={fresh} label="Schlüssel kopieren" />
        </div>
      )}
      <ErrorText text={err || list.error} />
    </section>
  );
}

function AuditLog() {
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [more, setMore] = useState(true);
  const [err, setErr] = useState('');

  const load = async (before?: string) => {
    try {
      const r = await api<{ events: AuditEvent[] }>(`/admin/audit?limit=50${before ? `&before=${encodeURIComponent(before)}` : ''}`);
      setEvents((prev) => (before ? [...prev, ...r.events] : r.events));
      setMore(r.events.length === 50);
    } catch (ex) {
      setErr(errorText(ex, 'Laden fehlgeschlagen.'));
    }
  };
  useEffect(() => { void load(); }, []);

  return (
    <section className={`${card} flex flex-col gap-2`} aria-label="Protokoll">
      <h2 className="text-lg font-semibold">Protokoll</h2>
      <p className="text-sm text-muted-foreground">Wer wann was geändert hat – auch über Schlüssel und Kommandozeile.</p>
      <ErrorText text={err} />
      <ul className="flex flex-col gap-1 text-sm">
        {events.map((e) => (
          <li key={e.id} className="rounded-lg bg-page px-3 py-2 flex flex-wrap gap-x-2">
            <span className="text-muted-foreground font-mono">{fmtDateTime(e.created_at)}</span>
            <span>{e.entity === 'session' ? ACTION_LABELS[e.action] ?? e.action : `${ENTITY_LABELS[e.entity] ?? e.entity} ${ACTION_LABELS[e.action] ?? e.action}`}</span>
            <span className="text-muted-foreground">{VIA_LABELS[e.via] ?? e.via}{e.email ? ` · ${e.email}` : ''}</span>
            {e.data && <span className="text-muted-foreground font-mono text-xs break-all">{JSON.stringify(e.data)}</span>}
          </li>
        ))}
      </ul>
      {more && events.length > 0 && (
        <button type="button" className={`${btnSecondary} self-start`} onClick={() => void load(events[events.length - 1].created_at)}>Ältere laden</button>
      )}
    </section>
  );
}
