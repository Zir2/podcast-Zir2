# Bedienung: Redaktionsplan und Folgen-Fahrplan

Für Patrick und Tobias. Einrichtung und Technik stehen in `ANLEITUNG_REDAKTIONSPLAN.md`.

## Das Wichtigste in einem Satz

Im **Redaktionsplan** stehen alle Themen. Ein Klick auf ein Thema öffnet den **Fahrplan der Folge**
mit fünf Schritten. Ein Häkchen zeigt, was erledigt ist, und die Seite öffnet immer den nächsten offenen Schritt.

## Redaktionsplan (`/admin/studio`)

- **Reiter:** Planung (Folgen mit Nummer), Themenideen, Archiv (erschienen), Abgelehnt, Alle.
- **Farbpunkte P und T:** eure Freigabe. Grün = passt, Gelb = Änderung gewünscht, Rot = nicht dieses Thema.
  „Freigegeben“ steht erst, wenn beide auf Grün sind. Stehen beide auf Rot, wandert das Thema nach „Abgelehnt“.
- **Neues Thema:** In der Planung bekommt es automatisch die nächste freie Nummer.
- **Themen suchen:** Die KI schlägt neue Themen vor, passend zu euren Abrufzahlen. Vorschläge landen unter
  „Themenideen“; nichts Bestehendes wird verändert.
- **Mehr:** Social-Media-Kalender, in alten Folgen suchen, Tabelle oder Sicherung herunterladen, Einstellungen.

## Fahrplan einer Folge

| Schritt | Was ihr dort macht | Erledigt, wenn … |
| --- | --- | --- |
| 1. Thema | Titel, Termine, Notizen; jeder setzt seine Farbe. Ein Kasten zeigt ähnliche alte Folgen. | beide Grün oder Status „Angenommen“ |
| 2. Vorbereitung | „Mit KI erstellen“: Gesprächsleitfaden und Zahlen mit Quelle. Jede Zahl prüfen und auf „Geprüft“ stellen. | Leitfaden da, alle Zahlen geprüft |
| 3. Aufnahme | Text der Aufnahme hochladen (eine Datei pro Person), Sprecher bei Bedarf korrigieren. | Text gespeichert |
| 4. Veröffentlichen | Shownotes und Kapitel, Clips vorschlagen lassen, gute Clips „Nehmen“. | Shownotes da und mindestens ein Clip genommen |
| 5. Social Media | 9:16-Video-Prompts zu den genommenen Clips, Beiträge für YouTube Shorts, Instagram und LinkedIn planen; nach 7 Tagen Abrufe eintragen. | Video-Prompts für alle genommenen Clips da und mindestens ein Beitrag auf „Geplant“ oder „Veröffentlicht“ |

## Die KI-Knöpfe

Jeder KI-Knopf arbeitet auf eine von zwei Arten, ihr müsst nichts auswählen:

- **Server eingerichtet:** Der Knopf erledigt alles selbst. Kosten werden mitgezählt; bei 10 USD im Monat ist Schluss.
- **Kein Server:** Der Knopf kopiert einen Auftrag. Claude oder Gemini öffnen, einfügen (Strg+V), die ganze Antwort
  kopieren, zurück auf der Seite einfügen, „Übernehmen“.

Alles, was die KI schreibt, ist ein Vorschlag. Zahlen gelten erst als belegt, wenn ihr sie geprüft habt.

## Text der Aufnahme erzeugen (auf dem PC)

1. Einzelspuren einer Folge in einen Ordner legen, z. B. `33_patrick.wav`, `33_tobias.wav`.
2. Den Ordner auf `tools/transkription/Transkribieren.cmd` ziehen. Beim ersten Mal dauert die Einrichtung etwas.
3. Neben jeder Spur entsteht eine `.srt`-Datei. Diese im Schritt „Aufnahme“ hochladen.

Die Tonaufnahmen bleiben auf dem PC.

## Wenn etwas nicht klappt

- **Rote Meldung oben im Schritt:** Sie sagt, was fehlt (z. B. „Erst den Text der Aufnahme hochladen“).
- **Antwort aus dem Chat wird nicht übernommen:** Die komplette Antwort einfügen, auch die geschweiften Klammern.
- **Seite zeigt alte Daten:** neu laden (F5).
