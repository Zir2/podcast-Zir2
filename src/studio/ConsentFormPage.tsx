import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Printer } from 'lucide-react';
import { repo } from './repo';
import { loadStudio } from './studioService';
import type { StudioGuest } from './guests';
import type { StudioTopic } from './types';

/**
 * Einwilligungs-Formular zum Ausdrucken oder als PDF speichern (Drucken → „Als PDF speichern“).
 * ENTWURF: vor dem ersten Einsatz rechtlich prüfen lassen.
 */
export default function ConsentFormPage() {
  const { guestId = '' } = useParams();
  const [guest, setGuest] = useState<StudioGuest | null>(null);
  const [topic, setTopic] = useState<StudioTopic | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const g = await repo.get<StudioGuest>('studio_guests', { id: guestId });
        if (!g) throw new Error('Gast nicht gefunden.');
        setGuest(g);
        const s = await loadStudio();
        setTopic(s.topics.find(t => t.id === g.topic_id) ?? null);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Laden fehlgeschlagen');
      }
    })();
  }, [guestId]);

  if (error) return <p className="p-8 text-rose-700">{error}</p>;
  if (!guest) return <p className="p-8">Lädt …</p>;
  const folge = topic ? `${topic.episode_number !== null ? `Folge #${topic.episode_number}: ` : ''}${topic.title}` : '________________';
  const line = <span className="inline-block min-w-[16rem] border-b border-black">&nbsp;</span>;

  return (
    <div className="min-h-screen bg-white text-black">
      <div className="mx-auto max-w-2xl p-10 text-[15px] leading-relaxed">
        <div className="print:hidden mb-6 flex items-center justify-between gap-4 rounded border border-amber-500 bg-amber-50 p-3 text-sm">
          <span><strong>Entwurf.</strong> Vor dem ersten Einsatz rechtlich prüfen lassen. Platzhalter in eckigen Klammern ausfüllen.</span>
          <button onClick={() => window.print()} className="inline-flex items-center gap-1 rounded bg-black px-3 py-1.5 text-white"><Printer className="h-4 w-4" /> Drucken / PDF</button>
        </div>
        <h1 className="text-2xl font-bold mb-1">Einwilligung zur Aufnahme und Veröffentlichung</h1>
        <p className="mb-6">Podcast „Zukunft ist relativ – Der KI Podcast“</p>

        <p><strong>Gast:</strong> {guest.name}</p>
        <p className="mb-4"><strong>Folge:</strong> {folge}{topic?.recording_date && `, Aufnahme am ${topic.recording_date.split('-').reverse().join('.')}`}</p>

        <p className="mb-2">Ich bin damit einverstanden, dass das Gespräch aufgezeichnet wird und dass die Aufnahme wie folgt genutzt wird:</p>
        <ol className="list-decimal pl-6 mb-4 space-y-1">
          <li>Veröffentlichung als Podcast-Folge auf den üblichen Plattformen (z. B. Spotify) und auf www.zukunft-ist-relativ.de,</li>
          <li>ein schriftliches Transkript des Gesprächs auf der Webseite,</li>
          <li>kurze Ausschnitte (Clips) mit Untertiteln für Social Media (z. B. TikTok, Instagram, Facebook, YouTube),</li>
          <li>Bearbeitung mit technischen Hilfsmitteln, auch KI-gestützt (z. B. Schnitt, Transkription, Vorschläge für Ausschnitte). Veröffentlicht wird erst nach Prüfung durch die Hosts.</li>
        </ol>
        <p className="mb-2">Mein Name {guest.name} darf in Titel, Beschreibung und Beiträgen zur Folge genannt werden.</p>
        <p className="mb-4">
          Ich kann diese Einwilligung jederzeit ohne Angabe von Gründen für die Zukunft widerrufen, formlos per E-Mail an [E-Mail-Adresse].
          Bereits veröffentlichte Inhalte werden dann, soweit möglich, entfernt. Die Rechtmäßigkeit der bis dahin erfolgten Nutzung bleibt unberührt.
        </p>
        <p className="mb-8">
          Verantwortlich: [Namen und Anschrift der Hosts]. Informationen zum Datenschutz: [Link zur Datenschutzerklärung].
        </p>

        <div className="grid grid-cols-2 gap-10 mt-12">
          <div><p>{line}</p><p className="text-sm">Ort, Datum</p></div>
          <div><p>{line}</p><p className="text-sm">Unterschrift {guest.name}</p></div>
        </div>
      </div>
    </div>
  );
}
