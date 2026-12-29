import { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { loadSettings, loadTemplates, PromptTemplate, saveSettings, saveTemplate } from './ai';
import { activePlatforms, ALL_PLATFORMS, loadSocialWebhookConfig, PLATFORM_LABELS, type SocialPlatform } from './social';
import { buttonClass, fieldClass, labelClass, sectionTitleClass } from './ui/styles';
import { Page, PageHeader, Loading, Checkbox, Field, Select, Tabs } from './ui';
import { toast } from './ui/toast';
import AiModels from './AiModels';


function errorText(e: unknown) {
  return e && typeof e === 'object' && 'message' in e ? String((e as { message: string }).message) : 'Unbekannter Fehler';
}

function TemplateEditor({ tpl, onSaved }: { tpl: PromptTemplate; onSaved: (t: PromptTemplate) => void }) {
  const [system, setSystem] = useState(tpl.system_prompt);
  const [user, setUser] = useState(tpl.user_prompt);
  const [busy, setBusy] = useState(false);
  const dirty = system !== tpl.system_prompt || user !== tpl.user_prompt;
  const isVoice = tpl.key === 'stimmprofil';

  return (
    <section className="rounded-surface border border-studio-line bg-studio-panel p-5 space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className={sectionTitleClass}>{tpl.name}</h2>
        <span className="text-xs text-studio-muted">zuletzt geändert {new Date(tpl.updated_at).toLocaleString('de-DE')}</span>
      </div>
      {tpl.description && <p className="text-sm text-studio-muted">{tpl.description}</p>}
      {!isVoice && (
        <div>
          <label className={labelClass}>Regeln für die KI (System-Prompt)</label>
          <textarea rows={7} className={`${fieldClass} font-mono`} value={system} onChange={e => setSystem(e.target.value)} />
        </div>
      )}
      <div>
        <label className={labelClass}>{isVoice ? 'Stimmprofil' : 'Auftrag (Platzhalter in doppelten geschweiften Klammern)'}</label>
        <textarea rows={isVoice ? 12 : 14} className={`${fieldClass} font-mono`} value={user} onChange={e => setUser(e.target.value)} />
      </div>
      <div className="flex items-center gap-3">
        <button disabled={busy || !dirty}
          onClick={async () => {
            setBusy(true);
            try { onSaved(await saveTemplate(tpl.id, { system_prompt: system, user_prompt: user })); toast(`„${tpl.name}“ gespeichert.`); }
            catch (e) { toast(errorText(e), 'error'); }
            finally { setBusy(false); }
          }}
          className={buttonClass('primary')}><Save className="h-4 w-4" /> Speichern</button>
        {dirty && <span className="text-sm text-studio-wait">Noch nicht gespeichert</span>}
      </div>
    </section>
  );
}

export default function SettingsPage() {
  const [templates, setTemplates] = useState<PromptTemplate[]>([]);
  const [platforms, setPlatforms] = useState<SocialPlatform[]>([]);
  const [notify, setNotify] = useState(false);
  const [cloudFolderUrl, setCloudFolderUrl] = useState('');
  const [webhookConfigured, setWebhookConfigured] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<'ki' | 'social' | 'hinweise' | 'prompts'>('ki');
  const [templateId, setTemplateId] = useState('');

  useEffect(() => {
    (async () => {
      try {
        const [s, t, wh] = await Promise.all([loadSettings(), loadTemplates(), loadSocialWebhookConfig()]);
        setTemplates(t);
        setWebhookConfigured(wh.configured);
        if (s) {
          setNotify(!!s.notify_email);
          setCloudFolderUrl(s.cloud_folder_url ?? '');
        }
        setPlatforms(activePlatforms(s));
      } catch (e) {
        toast(errorText(e), 'error');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const save = async () => {
    setBusy(true);
    try {
      if (platforms.length === 0) { setTab('social'); toast('Bitte mindestens einen Social-Media-Kanal ankreuzen.', 'error'); return; }
      await saveSettings({
        active_platforms: platforms,
        notify_email: notify,
        cloud_folder_url: cloudFolderUrl.trim() || null,
      });
      toast('Einstellungen gespeichert.');
    } catch (e) {
      toast(errorText(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return <Page><Loading /></Page>;
  }

  return (
    <Page>
        <PageHeader title="Einstellungen" />

        <Tabs label="Bereiche der Einstellungen" active={tab} onChange={setTab}
          items={[{ key: 'ki', label: 'KI' }, { key: 'social', label: 'Social Media' }, { key: 'hinweise', label: 'Hinweise' }, { key: 'prompts', label: 'Prompts' }]} />

        <section hidden={tab === 'prompts'} className="rounded-surface border border-studio-line bg-studio-panel p-5 md:p-6 space-y-4">
          <div hidden={tab !== 'ki'} className="space-y-4">
            <h2 className={sectionTitleClass}>KI auf dem Server (OpenRouter)</h2>
            <AiModels />
          </div>
          <div hidden={tab !== 'social'} className="space-y-4">
          <div>
            <p className={labelClass}>Social-Media-Kanäle</p>
            <div className="flex flex-wrap gap-3">
              {ALL_PLATFORMS.map(p => (
                <Checkbox checked={platforms.includes(p)}
                    onChange={e => setPlatforms(l => (e.target.checked ? [...l, p] : l.filter(x => x !== p)))}  key={p} label={<>{PLATFORM_LABELS[p]}</>} />
              ))}
            </div>
          </div>
          <div>
            <label className={labelClass} htmlFor="s-cloud-folder">
              Gemeinsamer Cloud-Ordner für Clip-Videos (Google Drive, OneDrive …)
            </label>
            <input
              id="s-cloud-folder"
              className={fieldClass}
              placeholder="https://drive.google.com/drive/folders/… oder https://onedrive.live.com/…"
              value={cloudFolderUrl}
              onChange={e => setCloudFolderUrl(e.target.value)}
            />
            <p className="mt-1 text-xs text-studio-muted">
              Erscheint im Schritt „Social Media“ als Direkt-Button, damit ihr fertige Videos sofort im gemeinsamen Ordner ablegen und am Clip verlinken könnt.
            </p>
          </div>
          <div className="rounded-surface border border-studio-line bg-studio-page p-3 text-xs text-studio-ink space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium text-studio-ink">Offene Social-Media-Schnittstelle (Webhook, z. B. n8n)</span>
              <span className={`rounded-full border px-2 py-0.5 text-xs ${
                webhookConfigured
                  ? 'border-studio-ok/40 bg-studio-ok/10 text-studio-ok'
                  : 'border-studio-line bg-studio-field text-studio-muted'
              }`}>
                {webhookConfigured ? 'Webhook aktiv' : 'Noch nicht gesetzt'}
              </span>
            </div>
            <p className="text-studio-muted">
              Für gebündeltes Veröffentlichen auf allen Kanälen <code>STUDIO_SOCIAL_WEBHOOK_URL</code> (und optional{' '}
              <code>STUDIO_SOCIAL_WEBHOOK_SECRET</code>) in <code>.env</code> bzw. Coolify eintragen. Das Studio sendet dann Folgen,
              Beitragstexte, Termine und Cloud-Video-Links im offenen JSON-Format <code>zir.social.publish.v1</code>.
            </p>
          </div>
          </div>
          <div hidden={tab !== 'hinweise'}>
          <Checkbox checked={notify} onChange={e => setNotify(e.target.checked)} label={<>E-Mail an den anderen, wenn jemand ein Thema auf Gelb oder Rot setzt oder ein Leitfaden fertig ist
            <span className="text-xs text-studio-muted">(braucht die Serverfunktion studio-notify)</span></>} />
          </div>
          <div hidden={tab === 'ki'} className="flex items-center [&[hidden]]:hidden gap-3 border-t border-studio-line pt-4">
            <button onClick={save} disabled={busy} className={buttonClass('primary')}>
              <Save className="h-4 w-4" /> Speichern
            </button>
          </div>
        </section>

        <div hidden={tab !== 'prompts'} className="space-y-4">
          <p className="text-sm text-studio-muted">Hier steht, was die KI bei jedem Knopf genau bekommt. Nur ändern, wenn ihr wisst, was ihr tut; Platzhalter in doppelten geschweiften Klammern nicht löschen.</p>
          <Field label="Auftrag auswählen" htmlFor="s-template" className="max-w-md">
            <Select id="s-template" value={templateId || templates[0]?.id || ''} onChange={e => setTemplateId(e.target.value)}>
              {templates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
            </Select>
          </Field>
          {templates.map(t => (
            <div key={t.id} hidden={t.id !== (templateId || templates[0]?.id)}>
              <TemplateEditor tpl={t} onSaved={u => setTemplates(list => list.map(x => (x.id === u.id ? u : x)))} />
            </div>
          ))}
        </div>
      </Page>
  );
}
