import { useState, type FormEvent } from 'react';
import { useParams } from 'react-router-dom';
import { Plus, Trash2, ExternalLink } from 'lucide-react';
import { api } from '../api.ts';
import { errorText, useChannels } from '../data.ts';
import { ChannelTag, ErrorText } from '../components/bits.tsx';
import { btnPrimary, btnSecondary, card, input } from '../ui.ts';
import { PLATFORMS, PLATFORM_LABELS, type Channel, type Platform } from '../../shared/planning.ts';

export function ChannelsPage() {
  const { id } = useParams();
  const { channels, colors, error, reload } = useChannels(id);
  const [platform, setPlatform] = useState<Platform>('instagram');
  const [name, setName] = useState('');
  const [handle, setHandle] = useState('');
  const [url, setUrl] = useState('');
  const [err, setErr] = useState('');

  const add = async (e: FormEvent) => {
    e.preventDefault();
    setErr('');
    try {
      await api(`/projects/${id}/channels`, { method: 'POST', body: { platform, name, handle, url } });
      setName(''); setHandle(''); setUrl('');
      reload();
    } catch (ex) {
      setErr(errorText(ex, 'Anlegen fehlgeschlagen.'));
    }
  };

  return (
    <div className="flex flex-col gap-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-semibold">Kanäle</h1>
        <p className="text-muted-foreground">Eure Konten je Plattform. Stella ist mit keiner Plattform verbunden – gepostet wird von Hand, Stella hält fest, wann und wo.</p>
      </div>
      <ErrorText text={error} />
      <section className={`${card} flex flex-col gap-2`}>
        {channels.length === 0 && <p className="text-muted-foreground">Noch keine Kanäle.</p>}
        {channels.map((ch) => <ChannelRow key={ch.id} ch={ch} color={colors[ch.id]} projectId={id!} onChange={reload} />)}
      </section>
      <form onSubmit={add} className={`${card} flex flex-col gap-3`} aria-label="Neuer Kanal">
        <h2 className="font-semibold">Neuer Kanal</h2>
        <label className="flex flex-col gap-1 text-sm">Plattform
          <select className={input} value={platform} onChange={(e) => setPlatform(e.target.value as Platform)}>
            {PLATFORMS.map((p) => <option key={p} value={p}>{PLATFORM_LABELS[p]}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">Name
          <input className={input} required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder="z. B. Zukunft ist relativ" />
        </label>
        <label className="flex flex-col gap-1 text-sm">Handle (optional)
          <input className={input} maxLength={200} value={handle} onChange={(e) => setHandle(e.target.value)} placeholder="@zukunftrelativ" />
        </label>
        <label className="flex flex-col gap-1 text-sm">Link zum Profil (optional)
          <input className={input} type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" />
        </label>
        <ErrorText text={err} />
        <button type="submit" className={`${btnPrimary} self-start`}><Plus className="h-4 w-4" aria-hidden /> Kanal anlegen</button>
      </form>
    </div>
  );
}

function ChannelRow({ ch, color, projectId, onChange }: { ch: Channel; color: string; projectId: string; onChange: () => void }) {
  const [err, setErr] = useState('');
  const remove = async () => {
    if (!window.confirm(`Kanal „${ch.name}“ löschen? Geplante Beiträge verlieren nur die Zuordnung, Einträge „Schon gepostet“ zu diesem Kanal werden mitgelöscht.`)) return;
    try {
      await api(`/projects/${projectId}/channels/${ch.id}`, { method: 'DELETE' });
      onChange();
    } catch (e) {
      setErr(errorText(e, 'Löschen fehlgeschlagen.'));
    }
  };
  return (
    <div className="flex items-center gap-3 rounded-lg px-2 min-h-[44px] hover:bg-muted" data-testid="channel-row">
      <ChannelTag platform={ch.platform} color={color} name={ch.name} />
      <div className="flex-1 min-w-0">
        <div className="font-medium truncate">{ch.name}</div>
        <div className="text-xs text-muted-foreground truncate">{PLATFORM_LABELS[ch.platform]}{ch.handle ? ` · ${ch.handle}` : ''}</div>
      </div>
      {ch.url && (
        <a href={ch.url} target="_blank" rel="noopener noreferrer" className={`${btnSecondary} w-11 px-0`} aria-label={`${ch.name} öffnen`}>
          <ExternalLink className="h-4 w-4" aria-hidden />
        </a>
      )}
      <button type="button" onClick={() => void remove()} className={`${btnSecondary} w-11 px-0`} aria-label={`${ch.name} löschen`}>
        <Trash2 className="h-4 w-4" aria-hidden />
      </button>
      <ErrorText text={err} />
    </div>
  );
}
