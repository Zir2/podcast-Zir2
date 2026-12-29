import { useState, useEffect } from 'react';
import { Plus, Trash2, ListPlus } from 'lucide-react';
import { Page, PageHeader, Loading, Field, Input, Select, Textarea, Button, Tabs, Section } from '../studio/ui';
import { confirmDialog } from '../studio/ui/confirm';
import { toast } from '../studio/ui/toast';
import EpisodeShare from '../components/EpisodeShare';
import { getAllEpisodes, getEpisodeByNumber, saveEpisodeLink, saveEpisodeLinks, deleteEpisodeLink } from '../lib/episodesService';
import { normalizeUrl, parseLinks } from '../lib/linkParser';
import { PodcastEpisode, EpisodeLink } from '../types';
import { iconButtonClass } from '../studio/ui/styles';

export default function AdminLinksPage() {
  const [episodes, setEpisodes] = useState<PodcastEpisode[]>([]);
  const [selectedEpisode, setSelectedEpisode] = useState<string>('');
  const [links, setLinks] = useState<EpisodeLink[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [mode, setMode] = useState<'einzeln' | 'mehrere'>('einzeln');

  const [newLink, setNewLink] = useState({
    title: '',
    url: '',
    description: ''
  });
  const [bulkText, setBulkText] = useState('');
  const bulkPreview = parseLinks(bulkText);

  useEffect(() => {
    const fetchEpisodes = async () => {
      try {
        const data = await getAllEpisodes();
        setEpisodes(data);
      } catch (error) {
        console.error('Failed to fetch episodes:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchEpisodes();
  }, []);

  useEffect(() => {
    const loadLinks = async () => {
      if (!selectedEpisode) {
        setLinks([]);
        return;
      }

      const episode = episodes.find(e => e.id === selectedEpisode);
      if (!episode) return;

      try {
        const episodeDetail = await getEpisodeByNumber(episode.episode);
        if (episodeDetail?.links) {
          setLinks(episodeDetail.links);
        } else {
          setLinks([]);
        }
      } catch (error) {
        console.error('Failed to load links:', error);
      }
    };

    loadLinks();
  }, [selectedEpisode, episodes]);

  const handleAddLink = async () => {
    if (!selectedEpisode || !newLink.title || !newLink.url) {
      toast('Bitte fülle alle Pflichtfelder aus.', 'error');
      return;
    }

    const url = normalizeUrl(newLink.url);
    if (!url) {
      toast(`„${newLink.url}“ ist keine gültige Webadresse. Beispiel: www.beispiel.de oder https://www.beispiel.de/artikel`, 'error');
      return;
    }

    setSaving(true);

    try {
      await saveEpisodeLink({
        episode_id: selectedEpisode,
        title: newLink.title,
        url,
        description: newLink.description,
        display_order: links.length
      });

      toast('Link erfolgreich hinzugefügt!');
      setNewLink({ title: '', url: '', description: '' });

      const episode = episodes.find(e => e.id === selectedEpisode);
      if (episode) {
        const episodeDetail = await getEpisodeByNumber(episode.episode);
        if (episodeDetail?.links) {
          setLinks(episodeDetail.links);
        }
      }
    } catch (error) {
      console.error('Failed to save link:', error);
      toast(error instanceof Error ? error.message : 'Fehler beim Speichern. Bitte versuche es erneut.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAddBulk = async () => {
    const { links: parsed, skipped } = bulkPreview;
    if (!selectedEpisode || parsed.length === 0) {
      toast('Keine Links erkannt. Bitte eine URL pro Zeile einfügen.', 'error');
      return;
    }

    setSaving(true);

    try {
      await saveEpisodeLinks(parsed.map((l, i) => ({
        episode_id: selectedEpisode,
        title: l.title,
        url: l.url,
        description: l.description,
        display_order: links.length + i
      })));

      const hint = skipped.length > 0 ? ` ${skipped.length} Zeile(n) ohne URL übersprungen.` : '';
      toast(`${parsed.length} Link(s) hinzugefügt!${hint}`);
      setBulkText('');

      const episode = episodes.find(e => e.id === selectedEpisode);
      if (episode) {
        const episodeDetail = await getEpisodeByNumber(episode.episode);
        if (episodeDetail?.links) {
          setLinks(episodeDetail.links);
        }
      }
    } catch (error) {
      console.error('Failed to save links:', error);
      toast(error instanceof Error ? error.message : 'Fehler beim Speichern. Bitte versuche es erneut.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteLink = async (linkId: string) => {
    if (!(await confirmDialog('Möchtest du diesen Link wirklich löschen?'))) return;

    try {
      await deleteEpisodeLink(linkId);
      setLinks(links.filter(link => link.id !== linkId));
      toast('Link erfolgreich gelöscht!');
    } catch (error) {
      console.error('Failed to delete link:', error);
      toast('Fehler beim Löschen. Bitte versuche es erneut.', 'error');
    }
  };

  const episode = episodes.find(x => x.id === selectedEpisode);

  return (
    <Page>
      <PageHeader title="Links" description="Weiterführende Links zu einzelnen Folgen der Webseite." />
      {loading ? <Loading /> : (
        <>
          <Section>
            <Field label="Folge auswählen" htmlFor="ln-episode">
              <Select id="ln-episode" value={selectedEpisode} onChange={e => setSelectedEpisode(e.target.value)}>
                <option value="">Bitte wählen …</option>
                {episodes.map(e => <option key={e.id} value={e.id}>Folge {e.episode}: {e.title}</option>)}
              </Select>
            </Field>
            {episode && <EpisodeShare number={episode.episode} title={episode.title} />}
          </Section>

          {selectedEpisode && (
            <>
              <Section title="Links hinzufügen">
                <Tabs label="Art des Hinzufügens" active={mode} onChange={setMode}
                  items={[{ key: 'einzeln', label: 'Einzeln' }, { key: 'mehrere', label: 'Mehrere auf einmal' }]} />
                <form hidden={mode !== 'einzeln'} className="space-y-4" onSubmit={e => { e.preventDefault(); handleAddLink(); }}>
                  <div className="grid gap-4 md:grid-cols-2">
                    <Field label="Titel *" htmlFor="ln-title">
                      <Input id="ln-title" value={newLink.title} onChange={e => setNewLink({ ...newLink, title: e.target.value })} placeholder="z. B. Studie über KI und Kreativität" />
                    </Field>
                    <Field label="Adresse *" htmlFor="ln-url">
                      <Input id="ln-url" inputMode="url" value={newLink.url} onChange={e => setNewLink({ ...newLink, url: e.target.value })} placeholder="www.beispiel.de/artikel" />
                    </Field>
                  </div>
                  <Field label="Beschreibung (optional)" htmlFor="ln-desc">
                    <Textarea id="ln-desc" rows={2} value={newLink.description} onChange={e => setNewLink({ ...newLink, description: e.target.value })} />
                  </Field>
                  <Button type="submit" variant="primary" icon={Plus} busy={saving}>Link hinzufügen</Button>
                </form>
                <div hidden={mode !== 'mehrere'} className="space-y-3">
                  <Field label="Eine Zeile pro Link" htmlFor="ln-bulk"
                    hint="Nur die Adresse reicht. Optional davor ein Titel und danach eine Beschreibung: Studie zu KI | https://… - Kurzfassung">
                    <Textarea id="ln-bulk" rows={6} value={bulkText} onChange={e => setBulkText(e.target.value)}
                      className="font-mono text-sm" placeholder={'https://example.com\nTitel | https://example.org - Beschreibung'} />
                  </Field>
                  {bulkText.trim() && (
                    <p className="text-sm text-studio-muted">
                      {bulkPreview.links.length} Link(s) erkannt
                      {bulkPreview.skipped.length > 0 && `, ${bulkPreview.skipped.length} Zeile(n) ohne Adresse werden übersprungen`}
                    </p>
                  )}
                  <Button variant="primary" icon={ListPlus} busy={saving} disabled={bulkPreview.links.length === 0} onClick={handleAddBulk}>Alle Links hinzufügen</Button>
                </div>
              </Section>

              {links.length > 0 && (
                <Section title="Vorhandene Links">
                  <ul className="divide-y divide-studio-line">
                    {links.map(link => (
                      <li key={link.id} className="flex items-start gap-3 py-3">
                        <div className="min-w-0 flex-1">
                          <p className="font-medium">{link.title}</p>
                          <p className="truncate text-sm text-studio-accent">{link.url}</p>
                          {link.description && <p className="text-sm text-studio-muted">{link.description}</p>}
                        </div>
                        <button type="button" onClick={() => handleDeleteLink(link.id)} aria-label={`Link „${link.title}“ löschen`}
                          className={iconButtonClass(true)}>
                          <Trash2 className="h-4 w-4" aria-hidden />
                        </button>
                      </li>
                    ))}
                  </ul>
                </Section>
              )}
            </>
          )}
        </>
      )}
    </Page>
  );
}
