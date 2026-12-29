import { useState, useEffect } from 'react';
import { Save, Download } from 'lucide-react';
import { Page, PageHeader, Loading, Field, Select, Textarea, Button, Section } from '../studio/ui';
import { toast } from '../studio/ui/toast';
import { getAllEpisodes, saveTranscription, getEpisodeByNumber } from '../lib/episodesService';
import { PodcastEpisode } from '../types';

export default function AdminTranscriptionsPage() {
  const [episodes, setEpisodes] = useState<PodcastEpisode[]>([]);
  const [selectedEpisode, setSelectedEpisode] = useState<string>('');
  const [transcriptionText, setTranscriptionText] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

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
    const loadTranscription = async () => {
      if (!selectedEpisode) {
        setTranscriptionText('');
        return;
      }

      const episode = episodes.find(e => e.id === selectedEpisode);
      if (!episode) return;

      try {
        const episodeDetail = await getEpisodeByNumber(episode.episode);
        if (episodeDetail?.transcription) {
          setTranscriptionText(episodeDetail.transcription.transcription_text);
        } else {
          setTranscriptionText('');
        }
      } catch (error) {
        console.error('Failed to load transcription:', error);
      }
    };

    loadTranscription();
  }, [selectedEpisode, episodes]);

  const handleSave = async () => {
    if (!selectedEpisode || !transcriptionText.trim()) {
      toast('Bitte wähle eine Episode und gib einen Text ein.', 'error');
      return;
    }

    setSaving(true);

    try {
      await saveTranscription(selectedEpisode, transcriptionText);
      toast('Transkript gespeichert.');
    } catch (error) {
      console.error('Failed to save transcription:', error);
      toast(error instanceof Error ? error.message : 'Fehler beim Speichern. Bitte versuche es erneut.', 'error');
    } finally {
      setSaving(false);
    }
  };

  // Lädt den Text aus dem Textfeld als .txt-Datei in den Download-Ordner des Browsers
  const handleDownload = () => {
    const episode = episodes.find(e => e.id === selectedEpisode);
    if (!episode || !transcriptionText.trim()) return;
    const slug = episode.title
      .toLowerCase()
      .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
      .replace(/ß/g, 'ss')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60);
    const filename = `folge-${String(episode.episode).padStart(2, '0')}${slug ? `-${slug}` : ''}.txt`;
    // BOM, damit Umlaute auch im Windows-Editor korrekt angezeigt werden
    const blob = new Blob(['\uFEFF' + transcriptionText.replace(/\r?\n/g, '\r\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Page>
      <PageHeader title="Transkripte" description="Transkripte zu einzelnen Folgen der Webseite hinzufügen oder bearbeiten." />
      {loading ? <Loading /> : (
        <Section>
          <Field label="Folge auswählen" htmlFor="tr-episode">
            <Select id="tr-episode" value={selectedEpisode} onChange={e => setSelectedEpisode(e.target.value)}>
              <option value="">Bitte wählen …</option>
              {episodes.map(e => <option key={e.id} value={e.id}>Folge {e.episode}: {e.title}</option>)}
            </Select>
          </Field>
          {selectedEpisode && (
            <>
              <Field label="Transkript" htmlFor="tr-text">
                <Textarea id="tr-text" rows={20} value={transcriptionText} onChange={e => setTranscriptionText(e.target.value)}
                  placeholder="Transkript der Folge hier einfügen" className="font-mono text-sm" />
              </Field>
              <div className="flex flex-wrap gap-3">
                <Button variant="primary" icon={Save} busy={saving} onClick={handleSave}>Transkript speichern</Button>
                <Button icon={Download} disabled={!transcriptionText.trim()} onClick={handleDownload}
                  title="Speichert den Text als .txt-Datei in deinem Download-Ordner">Als Datei herunterladen</Button>
              </div>
            </>
          )}
        </Section>
      )}
    </Page>
  );
}
