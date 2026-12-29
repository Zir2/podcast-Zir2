# Bedienung: Redaktionsplan und Folgen-Fahrplan

Für Patrick und Tobias. Einrichtung und Technik stehen in `ANLEITUNG_REDAKTIONSPLAN.md`.

## Das Wichtigste in einem Satz

Im **Redaktionsplan** stehen alle Themen. Ein Klick auf ein Thema öffnet den **Fahrplan der Folge**
mit fünf Schritten. Ein Häkchen zeigt, was erledigt ist, und die Seite öffnet immer den nächsten offenen Schritt.

## Das Menü (`/admin`)

Am PC links eine Seitenleiste, am Handy unten eine Leiste (Plan, Themen, Archiv, „Mehr“).

- **Studio:** Redaktionsplan, Themen suchen, Archiv, Zahlen,
  Gastauftritte, Einstellungen.
- **Webseite:** Transkripte, Links, Analytics, Episoden-Sync, Backup, Webseite ansehen.

## Redaktionsplan (`/admin/studio`)

- **Reiter:** **Geplant** (mit Folgennummer), **Ideen**, **Archiv** (erschienen), **Abgelehnt**.
- **Suche** über alle Reiter, auch in den Transkripten erschienener Folgen („Im Transkript: …“).
- **Farbpunkte (Anfangsbuchstabe):** eure Freigabe. Grün = passt, Gelb = Änderung gewünscht, Rot = nicht dieses Thema.
  Stehen beide auf Grün, gilt ein Vorschlag als „Angenommen“ und bekommt die nächste freie Folgennummer (wenn noch keine
  eingetragen ist). Stehen beide auf Rot, wandert das Thema nach „Abgelehnt“.
- **Folgennummer** lässt sich auch von Hand eintragen, z. B. um eine Folge vorzuziehen. Doppelte Nummern verhindert das Studio nicht.
- **Papierkorb** am Thema: löscht endgültig. Die Themensuche darf es später wieder vorschlagen.
- **Themen suchen:** Die KI schlägt neue Themen vor, passend zu euren Abrufzahlen. Vorschläge landen unter
  „Ideen“; nichts Bestehendes wird verändert.

## Fahrplan einer Folge

| Schritt | Was ihr dort macht | Erledigt, wenn … |
| --- | --- | --- |
| 1. Thema | Titel, Termine, Notizen; jeder setzt seine Farbe. Ein Kasten zeigt ähnliche alte Folgen. Gäste mit Einwilligung eintragen. | beide Grün oder Status „Angenommen“ |
| 2. Vorbereitung | Jeder bekommt seinen **eigenen Spickzettel** aus seinem Blickwinkel (laut Stimmprofil): Einstieg, Hintergrund, eigene Schwerpunkte, Fragen an den anderen. Dazu gemeinsame Zahlen mit Quelle – jede prüfen und auf „Geprüft“ stellen. Zwei NotebookLM-Knöpfe: allgemeiner und persönlicher Auftrag. | Vorbereitung da, alle Zahlen geprüft |
| 3. Aufnahme | Text der Aufnahme hochladen (eine Datei pro Person), Sprecher bei Bedarf korrigieren. | Text gespeichert |
| 4. Veröffentlichen | **Ein KI-Auftrag** liefert Shownotes, Kapitel, Tags/Hashtags, Clips und Video-Prompts. Gute Clips „Nehmen“. | Shownotes da, mindestens ein Clip genommen, alle Gäste eingewilligt |
| 5. Social Media | 9:16-Video-Prompts zu den genommenen Clips, Beiträge für eure Kanäle planen (Standard: TikTok, Instagram, Facebook; außerdem YouTube Shorts, LinkedIn und X); nach dem Posten Aufrufe und Link eintragen, nach 7 Tagen die Abrufe der Folge. | Video-Prompts für alle genommenen Clips da und mindestens ein Beitrag auf „Geplant“ oder „Veröffentlicht“ |

**Speichern:** Ab Schritt 2 speichert das Studio von selbst („Speichert …“ / „Gespeichert“). Schritt 1, Gäste,
Gastauftritte und Einstellungen haben weiter einen Speichern-Knopf.

**Stimmprofil:** Unter Einstellungen → Stimmprofil die Abschnitte „## Patrick“ und „## Tobias“ ausfüllen (Blickwinkel,
typische Fragen, Rolle). Daraus entsteht die persönliche Vorbereitung.

## Die KI-Knöpfe

Jeder KI-Knopf arbeitet auf eine von zwei Arten, ihr müsst nichts auswählen:

- **OpenRouter eingerichtet:** Der Knopf erledigt alles selbst, mit dem aktiven Modell aus den Einstellungen. Es sind nur
  kostenlose Modelle möglich, höchstens 45 Aufrufe am Tag.
- **Kopieren und einfügen:** Der Knopf kopiert einen Auftrag. Claude, ChatGPT oder Gemini öffnen, einfügen (Strg+V),
  die ganze Antwort kopieren, zurück auf der Seite einfügen, „Übernehmen“. Geht immer, auch ohne OpenRouter. Den Auftragstext seht ihr dabei auch auf der Seite (auch mit OpenRouter: „Auftrag anzeigen und selbst ausführen“).
- **Mit Studio-Connector** (Claude Desktop, Claude Code, Gemini CLI): Statt einzufügen dort sagen „Erledige den offenen
  Studio-Auftrag“, dann hier „Antwort vom Connector holen“ und „Übernehmen“. Einrichtung: `tools/mcp-studio/README.md`.

Alles, was die KI schreibt, ist ein Vorschlag. Zahlen gelten erst als belegt, wenn ihr sie geprüft habt.

## Text der Aufnahme erzeugen (auf dem PC)

1. Einzelspuren einer Folge in einen Ordner legen, z. B. `33_patrick.wav`, `33_tobias.wav`.
2. Den Ordner auf `tools/transkription/Transkribieren.cmd` ziehen. Beim ersten Mal dauert die Einrichtung etwas.
3. Neben jeder Spur entsteht eine `.srt`-Datei. Diese im Schritt „Aufnahme“ hochladen.

Die Tonaufnahmen bleiben auf dem PC.

## Gäste

Im Schritt „Thema“ unter „Gäste“ eintragen. „Formular drucken“, unterschreiben lassen, Scan oder Foto hochladen: Dann steht
die Einwilligung auf „Erteilt“. Solange ein Gast nicht eingewilligt hat, sind Clips und Social Media gesperrt. Widerruft
jemand, auf „Widerrufen“ stellen; das Studio zeigt dann, was ihr von Hand entfernen müsst.

## Zahlen und Monatsbericht

Menü „Zahlen“. Einmal im Monat die Gesamt-Statistik aus Spotify for Creators als CSV hochladen.
Auffällige Ausreißer werden markiert und nicht mitgezählt. „Als Text kopieren“ für Tobias oder die Notizen.

## Wenn etwas nicht klappt

- **Rote Meldung oben im Schritt:** Sie sagt, was fehlt (z. B. „Erst den Text der Aufnahme hochladen“).
- **Antwort aus dem Chat wird nicht übernommen:** Die komplette Antwort einfügen, auch die geschweiften Klammern.
- **Seite zeigt alte Daten:** neu laden (F5).
- **KI-Knopf gesperrt mit „Gesperrt bis zur Einwilligung“:** Im Schritt „Thema“ die Einwilligung des Gasts eintragen.
