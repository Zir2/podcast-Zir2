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

/** Abschnitt „## Name“ aus dem Stimmprofil (bis zur nächsten Überschrift), sonst leer. */
export function personProfile(voice: string, name: string): string {
  const lines = voice.split(/\r?\n/);
  const start = lines.findIndex(l => /^#{1,3}\s+/.test(l) && l.replace(/^#{1,3}\s+/, '').trim().toLowerCase() === name.trim().toLowerCase());
  if (start < 0) return '';
  const rest = lines.slice(start + 1);
  const end = rest.findIndex(l => /^#{1,3}\s+/.test(l));
  return (end < 0 ? rest : rest.slice(0, end)).join('\n').trim();
}

/**
 * Persönlicher NotebookLM-Auftrag: wie der allgemeine, aber als Spickzettel für eine Person
 * aus ihrem Blickwinkel laut Stimmprofil. Der allgemeine Auftrag bleibt unverändert daneben.
 */
export function buildPersonalNotebookPrompt(
  topic: Pick<TopicDraft, 'episode_number' | 'title' | 'summary' | 'notes' | 'recording_date'>,
  archive: Pick<StudioTopic, 'episode_number' | 'title' | 'summary'>[],
  person: string,
  partner: string,
  voice: string,
): string {
  const base = buildNotebookPrompt(topic, archive);
  const own = personProfile(voice, person);
  const other = personProfile(voice, partner);
  const taskStart = base.indexOf('AUFGABE:');
  const rulesStart = base.indexOf('REGELN:');
  const personal = [
    `AUFGABE: Erstelle aus den hochgeladenen Quellen eine persönliche Vorbereitung für ${person}, kein Drehbuch für beide und keine fertigen Meinungen. ${partner} bekommt eine eigene Vorbereitung.`,
    `1. Dein Einstieg: ein Aufhänger in 2–3 Sätzen, den ${person} in eigenen Worten bringen kann`,
    '2. Hintergrund: 5 bis 7 Stichpunkte, was man wissen sollte',
    `3. Deine Schwerpunkte: 3 bis 4 Blickwinkel passend zum Profil von ${person}, jeweils mit einer offenen Frage zum Weiterdenken`,
    `4. Frag ${partner}: 2 bis 3 Fragen, die ${partner} aus seinem Blickwinkel herausfordern`,
    '5. Zahlen und Fakten: jeweils mit Quelle und Datum der Quelle',
    '6. Zwei bis drei Stellen, die sich als 30–60-Sekunden-Clip eignen, und eine Frage an die Hörer',
    '',
    own ? `PROFIL VON ${person.toUpperCase()}:\n${own}` : `PROFIL VON ${person.toUpperCase()}: (im Stimmprofil noch nicht ausgefüllt)`,
    other ? `\nPROFIL VON ${partner.toUpperCase()} (andere Schwerpunkte setzen, damit ihr euch ergänzt):\n${other}` : '',
    '',
  ].join('\n');
  if (taskStart < 0 || rulesStart < 0) return `${base}\n\n${personal}`;
  return base.slice(0, taskStart) + personal + base.slice(rulesStart);
}
