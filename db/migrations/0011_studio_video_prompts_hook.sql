-- Video-Prompts neu ausgerichtet (Wunsch Patrick, 17.12.2026):
-- kein Splitscreen und keine Moderatoren im Bild, sondern ein starkes Aufhänger-Bild,
-- das den Clip zusammenfasst; die Sprecherstimme läuft mit synchronen Untertiteln mit;
-- unten steht immer als Klartext www.zukunft-ist-relativ.de.
-- Nur unveränderte Standard-Vorlagen (updated_by_email is null) anfassen.

update studio_prompt_templates set
  system_prompt = replace(system_prompt,
    E'- video_prompt je Clip: visueller Aufhänger der ersten 3 s, B-Roll- oder Bild-Idee (keine Markenlogos, keine echten fremden Gesichter), 3–5 hervorgehobene Untertitel-Wörter, Überleitung zur ganzen Folge in den letzten 3 s.',
    E'- video_prompt je Clip (9:16): kein Splitscreen, keine Moderatoren oder Sprecher im Bild. Ein starkes, klares Aufhänger-Bild, das die Kernaussage des Clips in einem Motiv zusammenfasst (keine Markenlogos, keine echten fremden Gesichter). Die Sprecherstimme läuft durchgehend mit, unten Untertitel synchron zum Gesprochenen (3–5 Schlüsselwörter hervorgehoben). Ganz unten dauerhaft gut lesbar als Klartext: www.zukunft-ist-relativ.de. Letzte 3 s: Hinweis auf die ganze Folge.'),
  user_prompt = replace(user_prompt,
    '"video_prompt":"9:16: Erste 3 s …, B-Roll …, Untertitel-Fokus …, Schluss …"',
    '"video_prompt":"9:16, kein Splitscreen: Aufhänger-Bild …, Untertitel synchron zur Stimme (Fokus: …), unten dauerhaft www.zukunft-ist-relativ.de, Schluss …"'),
  updated_at = now()
where key = 'nachbereitung' and updated_by_email is null;

update studio_prompt_templates set
  system_prompt = replace(system_prompt,
    E'visueller Aufhänger der ersten 3 Sekunden, passende B-Roll- oder Bild-Idee (keine geschützten Markenlogos, keine echten fremden Gesichter), welche 3 bis 5 Wörter im Untertitel hervorgehoben werden und wie die letzten 3 Sekunden zur ganzen Folge überleiten.',
    E'kein Splitscreen und keine Moderatoren oder Sprecher im Bild, sondern ein starkes, klares Aufhänger-Bild, das die Kernaussage des Clips in einem Motiv zusammenfasst (keine geschützten Markenlogos, keine echten fremden Gesichter); die Sprecherstimme läuft durchgehend mit, unten Untertitel synchron zum Gesprochenen mit 3 bis 5 hervorgehobenen Schlüsselwörtern; ganz unten dauerhaft gut lesbar als Klartext www.zukunft-ist-relativ.de; die letzten 3 Sekunden leiten zur ganzen Folge über.'),
  user_prompt = replace(user_prompt,
    '9:16-Bildaufbau: Erste 3s ..., B-Roll/Schnitt ..., Untertitel-Fokus ..., Schluss ...',
    '9:16, kein Splitscreen: Aufhänger-Bild ..., Untertitel synchron zur Stimme (Fokus: ...), unten dauerhaft www.zukunft-ist-relativ.de, Schluss ...'),
  updated_at = now()
where key = 'social' and updated_by_email is null;
