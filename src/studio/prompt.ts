import type { StudioTopic, TopicDraft } from './types';

/**
 * Baut aus einem Thema einen fertigen Prompt für Google NotebookLM.
 * NotebookLM hat keine offizielle Schnittstelle: Der Prompt wird kopiert und
 * dort eingefügt, nachdem die Quellen zum Thema hochgeladen sind.
 * Die Liste der erschienenen Folgen hilft, Dopplungen zu vermeiden und
 * auf frühere Folgen zu verweisen.
 */
export function buildNotebookPrompt(
  topic: Pick<TopicDraft, 'episode_number' | 'title' | 'summary' | 'notes' | 'recording_date'>,
  archive: Pick<StudioTopic, 'episode_number' | 'title' | 'summary'>[],
): string {
  const nr = topic.episode_number !== null ? `Folge #${topic.episode_number}: ` : '';
  const published = archive
    .filter(a => a.title.trim())
    .sort((a, b) => (b.episode_number ?? 0) - (a.episode_number ?? 0))
    .map(a => `- ${a.episode_number !== null ? `#${a.episode_number} ` : ''}${a.title}${a.summary ? ` – ${a.summary}` : ''}`)
    .join('\n');

  return [
    'Du bereitest eine Folge des Podcasts „Zukunft ist relativ – Der KI Podcast“ vor.',
    'Patrick und Tobias sprechen alle zwei Wochen etwa 30 Minuten über KI, Gesellschaft, Technologie und Zukunft,',
    'locker und verständlich für Hörer ohne Fachwissen.',
    '',
    `THEMA: ${nr}${topic.title.trim() || '(noch ohne Titel)'}`,
    topic.summary?.trim() ? `WORUM ES GEHT: ${topic.summary.trim()}` : '',
    topic.recording_date ? `AUFNAHME: ${topic.recording_date.split('-').reverse().join('.')}` : '',
    topic.notes?.trim() ? `\nUNSERE BISHERIGEN NOTIZEN:\n${topic.notes.trim()}` : '',
    '',
    'AUFGABE: Erstelle aus den hochgeladenen Quellen einen Gesprächsleitfaden mit:',
    '1. Aufhänger für den Einstieg (ein Bild, eine Zahl oder eine Alltagsfrage, die sofort neugierig macht)',
    '2. 5 bis 7 Kernfragen in sinnvoller Reihenfolge, mit klarem Konflikt oder Spannungsbogen',
    '3. Zahlen und Fakten: jeweils mit Quelle und Datum der Quelle',
    '4. Pro- und Contra-Positionen, damit Patrick und Tobias kontrovers diskutieren können',
    '5. Zwei bis drei Stellen, die sich als 30–60-Sekunden-Clip für Social Media eignen',
    '6. Abschlussfrage an die Hörer',
    '',
    'REGELN:',
    '- Nutze nur die hochgeladenen Quellen. Was dort nicht steht, kennzeichne als „nicht belegt“.',
    '- Markiere Angaben, die sich schnell ändern (Zahlen, Gesetze, Preise), mit „vor der Aufnahme prüfen“.',
    '- Antworte auf Deutsch, in kurzen Stichpunkten.',
    published
      ? `- Diese Folgen sind schon erschienen. Wiederhole sie nicht, verweise aber auf passende Folgen mit Nummer:\n${published}`
      : '',
  ]
    .filter(line => line !== '')
    .join('\n');
}
