import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Loader2, Save } from 'lucide-react';
import { AiSettings, loadSettings, loadTemplates, monthCostUsd, PromptTemplate, saveSettings, saveTemplate } from './ai';
import { activePlatforms, ALL_PLATFORMS, loadHandoffTargets, loadSocialWebhookConfig, PLATFORM_LABELS, type HandoffConfig, type SocialPlatform } from './social';

const input = 'w-full rounded-lg bg-slate-800/80 border border-white/10 px-3 py-2 text-white text-sm focus:outline-none focus:border-cyan-400';
const btn = 'inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium disabled:opacity-50';
const label = 'block text-xs uppercase tracking-wide text-slate-400 mb-1';

function errorText(e: unknown) {
  return e && typeof e === 'object' && 'message' in e ? String((e as { message: string }).message) : 'Unbekannter Fehler';
}

function TemplateEditor({ tpl, onSaved }: { tpl: PromptTemplate; onSaved: (t: PromptTemplate) => void }) {
  const [system, setSystem] = useState(tpl.system_prompt);
  const [user, setUser] = useState(tpl.user_prompt);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const dirty = system !== tpl.system_prompt || user !== tpl.user_prompt;
  const isVoice = tpl.key === 'stimmprofil';

  return (
    <section className="rounded-2xl border border-white/10 bg-slate-900/70 p-5 space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold">{tpl.name}</h2>
        <span className="text-xs text-slate-500">zuletzt geändert {new Date(tpl.updated_at).toLocaleString('de-DE')}</span>
      </div>
      {tpl.description && <p className="text-sm text-slate-400">{tpl.description}</p>}
      {!isVoice && (
        <div>
          <label className={label}>Regeln für die KI (System-Prompt)</label>
          <textarea rows={7} className={`${input} font-mono`} value={system} onChange={e => setSystem(e.target.value)} />
        </div>
      )}
      <div>
        <label className={label}>{isVoice ? 'Stimmprofil' : 'Auftrag (Platzhalter in doppelten geschweiften Klammern)'}</label>
        <textarea rows={isVoice ? 12 : 14} className={`${input} font-mono`} value={user} onChange={e => setUser(e.target.value)} />
      </div>
      <div className="flex items-center gap-3">
        <button disabled={busy || !dirty}
          onClick={async () => {
            setBusy(true); setMsg(null);
            try { onSaved(await saveTemplate(tpl.id, { system_prompt: system, user_prompt: user })); setMsg('Gespeichert.'); }
            catch (e) { setMsg(errorText(e)); }
            finally { setBusy(false); }
          }}
          className={`${btn} bg-cyan-500 text-slate-900 hover:bg-cyan-400`}><Save className="h-4 w-4" /> Speichern</button>
        {msg && <span className="text-sm text-slate-300">{msg}</span>}
      </div>
    </section>
  );
}

export default function SettingsPage() {
  const [settings, setSettings] = useState<AiSettings | null>(null);
  const [templates, setTemplates] = useState<PromptTemplate[]>([]);
  const [spent, setSpent] = useState(0);
  const [model, setModel] = useState('');
  const [limit, setLimit] = useState('10');
  const [web, setWeb] = useState(false);
  const [platforms, setPlatforms] = useState<SocialPlatform[]>([]);
  const [notify, setNotify] = useState(false);
  const [cloudFolderUrl, setCloudFolderUrl] = useState('');
  const [webhookConfigured, setWebhookConfigured] = useState(false);
  const [handoffs, setHandoffs] = useState<HandoffConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const [s, t, c, wh, ho] = await Promise.all([loadSettings(), loadTemplates(), monthCostUsd(), loadSocialWebhookConfig(), loadHandoffTargets()]);
        setSettings(s);
        setTemplates(t);
        setSpent(c);
        setWebhookConfigured(wh.configured);
        setHandoffs(ho);
        if (s) {
          setModel(s.model);
          setLimit(String(s.monthly_limit_usd));
          setWeb(s.web_search);
          setNotify(!!s.notify_email);
          setCloudFolderUrl(s.cloud_folder_url ?? '');
        }
        setPlatforms(activePlatforms(s));
      } catch (e) {
        setMsg(errorText(e));
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const save = async () => {
    const l = Number(limit.replace(',', '.'));
    if (!Number.isFinite(l) || l < 0) { setMsg('Bitte ein gültiges Limit eingeben (0 schaltet den Server-Modus aus).'); return; }
    setBusy(true); setMsg(null);
    try {
      if (platforms.length === 0) { setMsg('Bitte mindestens einen Social-Media-Kanal ankreuzen.'); return; }
      const s = await saveSettings({
        model: model.trim(),
        monthly_limit_usd: l,
        web_search: web,
        active_platforms: platforms,
        notify_email: notify,
        cloud_folder_url: cloudFolderUrl.trim() || null,
      });
      setSettings(s);
      setMsg('Einstellungen gespeichert.');
    } catch (e) {
      setMsg(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return <div className="min-h-screen bg-page-bg flex items-center justify-center"><Loader2 className="h-10 w-10 animate-spin text-cyan-400" /></div>;
  }

  return (
    <div className="min-h-screen bg-page-bg text-white">
      <main className="w-full px-4 md:px-8 py-8 space-y-6">
        <Link to="/admin/studio" className="inline-flex items-center gap-2 text-sm text-slate-400 hover:text-white">
          <ArrowLeft className="h-4 w-4" /> Alle Themen
        </Link>
        <h1 className="text-2xl md:text-3xl font-bold">Studio-Einstellungen</h1>

        <section className="rounded-2xl border border-white/10 bg-slate-900/70 p-5 space-y-4">
          <h2 className="text-lg font-semibold">KI auf dem Server (OpenRouter)</h2>
          <p className="text-sm text-slate-300">Ohne diese Einrichtung funktioniert alles trotzdem: Die KI-Knöpfe kopieren dann einen Auftrag, den ihr in Claude, ChatGPT oder Gemini einfügt.</p>
          <p className="text-sm text-slate-400">
            Der Schlüssel steht nicht hier, sondern als Umgebungsvariable <code>OPENROUTER_API_KEY</code> auf dem Server
            (lokal in der Datei <code>.env</code>, live in Coolify). Setzt zusätzlich bei OpenRouter ein Ausgabenlimit am Schlüssel; das Limit hier ist die zweite Sicherung.
          </p>
          <div className="grid gap-4 md:grid-cols-3">
            <div className="md:col-span-2">
              <label className={label} htmlFor="s-model">Modell (Kennung von openrouter.ai/models)</label>
              <input id="s-model" className={input} placeholder="anbieter/modellname" value={model} onChange={e => setModel(e.target.value)} />
            </div>
            <div>
              <label className={label} htmlFor="s-limit">Monatslimit in USD</label>
              <input id="s-limit" className={input} inputMode="decimal" value={limit} onChange={e => setLimit(e.target.value)} />
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={web} onChange={e => setWeb(e.target.checked)} />
            Websuche einschalten (bessere Quellen, kostet pro Anfrage etwas extra)
          </label>
          <div>
            <p className={label}>Social-Media-Kanäle</p>
            <div className="flex flex-wrap gap-3">
              {ALL_PLATFORMS.map(p => (
                <label key={p} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={platforms.includes(p)}
                    onChange={e => setPlatforms(l => (e.target.checked ? [...l, p] : l.filter(x => x !== p)))} />
                  {PLATFORM_LABELS[p]}
                </label>
              ))}
            </div>
          </div>
          <div>
            <label className={label} htmlFor="s-cloud-folder">
              Gemeinsamer Cloud-Ordner für Clip-Videos (Google Drive, OneDrive …)
            </label>
            <input
              id="s-cloud-folder"
              className={input}
              placeholder="https://drive.google.com/drive/folders/… oder https://onedrive.live.com/…"
              value={cloudFolderUrl}
              onChange={e => setCloudFolderUrl(e.target.value)}
            />
            <p className="mt-1 text-xs text-slate-400">
              Erscheint im Schritt „Social Media“ als Direkt-Button, damit ihr fertige Videos sofort im gemeinsamen Ordner ablegen und am Clip verlinken könnt.
            </p>
          </div>
          <HandoffBox target="postiz" cfg={handoffs.find(h => h.target === 'postiz') ?? null} />
          <HandoffBox target="stella" cfg={handoffs.find(h => h.target === 'stella') ?? null} />
          <div className="rounded-xl border border-white/10 bg-slate-950/40 p-3 text-xs text-slate-300 space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium text-white">Offene Social-Media-Schnittstelle (Webhook, z. B. n8n)</span>
              <span className={`rounded-full border px-2 py-0.5 text-[11px] ${
                webhookConfigured
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                  : 'border-white/15 bg-white/5 text-slate-400'
              }`}>
                {webhookConfigured ? 'Webhook aktiv' : 'Noch nicht gesetzt'}
              </span>
            </div>
            <p className="text-slate-400">
              Für gebündeltes Veröffentlichen auf allen Kanälen <code>STUDIO_SOCIAL_WEBHOOK_URL</code> (und optional{' '}
              <code>STUDIO_SOCIAL_WEBHOOK_SECRET</code>) in <code>.env</code> bzw. Coolify eintragen. Das Studio sendet dann Folgen,
              Beitragstexte, Termine und Cloud-Video-Links im offenen JSON-Format <code>zir.social.publish.v1</code>.
            </p>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={notify} onChange={e => setNotify(e.target.checked)} />
            E-Mail an den anderen, wenn jemand ein Thema auf Gelb oder Rot setzt oder ein Leitfaden fertig ist
            <span className="text-xs text-slate-500">(braucht die Serverfunktion studio-notify)</span>
          </label>
          <p className="text-sm text-slate-300">
            Verbraucht in diesem Monat: <strong>{spent.toFixed(2)} USD</strong> von {Number(settings?.monthly_limit_usd ?? 0).toFixed(2)} USD
          </p>
          <div className="flex items-center gap-3">
            <button onClick={save} disabled={busy} className={`${btn} bg-cyan-500 text-slate-900 hover:bg-cyan-400`}>
              <Save className="h-4 w-4" /> Speichern
            </button>
            {msg && <span className="text-sm text-slate-300">{msg}</span>}
          </div>
        </section>

        <details className="rounded-2xl border border-white/10 bg-slate-900/40 p-5">
          <summary className="cursor-pointer text-lg font-semibold">Für Fortgeschrittene: Aufträge an die KI und Stimmprofil</summary>
          <p className="mt-2 text-sm text-slate-400">Hier steht, was die KI bei jedem Knopf genau bekommt. Nur ändern, wenn ihr wisst, was ihr tut; Platzhalter in doppelten geschweiften Klammern nicht löschen.</p>
          <div className="mt-4 space-y-6">
            {templates.map(t => (
              <TemplateEditor key={t.id} tpl={t} onSaved={u => setTemplates(list => list.map(x => (x.id === u.id ? u : x)))} />
            ))}
          </div>
        </details>
      </main>
    </div>
  );
}

const HANDOFF_TEXT = {
  postiz: {
    title: 'Postiz (Beiträge als Entwurf übergeben)',
    off: <>Optional. Ohne Postiz funktioniert das Studio vollständig; Beiträge lassen sich wie bisher kopieren.
      Zum Anbinden <code>POSTIZ_URL</code> und <code>POSTIZ_API_KEY</code> in <code>.env</code> bzw. Coolify eintragen
      (Anleitung: <code>deploy/postiz.md</code>).</>,
    missing: 'in Postiz nicht verbunden',
    present: 'verbunden',
  },
  stella: {
    title: 'Stella (Beiträge und Video-Links übergeben, gepostet wird von Hand)',
    off: <>Optional, unabhängig von Postiz. Zum Anbinden in Stella unter Projekt-Einstellungen einen API-Schlüssel anlegen und
      <code> STELLA_URL</code> sowie <code>STELLA_API_KEY</code> in <code>.env</code> bzw. Coolify eintragen.</>,
    missing: 'kein Stella-Kanal (Plattform wird als Absicht übergeben)',
    present: 'Kanal',
  },
} as const;

/** Status eines Übergabe-Ziels in den Einstellungen. Nicht eingerichtet = nur Hinweis. */
function HandoffBox({ target, cfg }: { target: 'postiz' | 'stella'; cfg: HandoffConfig | null }) {
  const t = HANDOFF_TEXT[target];
  return (
    <div className="rounded-xl border border-white/10 bg-slate-950/40 p-3 text-xs text-slate-300 space-y-2" data-testid={`settings-${target}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium text-white">{t.title}</span>
        <span className={`rounded-full border px-2 py-0.5 text-[11px] ${
          cfg?.configured && cfg.reachable !== false
            ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
            : cfg?.configured
              ? 'border-amber-400/40 bg-amber-400/15 text-amber-200'
              : 'border-white/15 bg-white/5 text-slate-400'
        }`}>
          {!cfg?.configured ? 'Nicht angebunden' : cfg.reachable === false ? 'Nicht erreichbar' : 'Angebunden'}
        </span>
      </div>
      {!cfg?.configured ? (
        <p className="text-slate-400">{t.off}</p>
      ) : cfg.reachable === false ? (
        <p className="text-amber-200">{cfg.error}</p>
      ) : (
        <>
          {cfg.project && <p>Projekt in Stella: <strong className="text-white">{cfg.project.name}</strong></p>}
          <ul className="flex flex-wrap gap-1.5">
            {cfg.platforms.map(p => (
              <li key={p.platform} className={`rounded-full border px-2 py-0.5 ${
                p.connected ? 'border-emerald-500/40 text-emerald-200' : 'border-white/15 text-slate-500'
              }`}>
                {PLATFORM_LABELS[p.platform]}: {p.connected ? `${t.present}${p.name ? ` (${p.name})` : ''}` : t.missing}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
