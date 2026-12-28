# Bedienung: Redaktionsplan und Folgen-Fahrplan

Für Patrick und Tobias. Einrichtung und Technik stehen in `ANLEITUNG_REDAKTIONSPLAN.md`.

## Das Wichtigste in einem Satz

Im **Redaktionsplan** stehen alle Themen. Ein Klick auf ein Thema öffnet den **Fahrplan der Folge**
mit fünf Schritten. Ein Häkchen zeigt, was erledigt ist, und die Seite öffnet immer den nächsten offenen Schritt.

## Das Menü (`/admin`)

Am PC links eine Seitenleiste, am Handy unten eine Leiste (Plan, Themen, Kalender, Archiv, „Mehr“).

- **Studio:** Redaktionsplan, Themen suchen, Social-Media-Kalender, Alte Folgen durchsuchen, Zahlen & Bericht,
  Gastauftritte, Einstellungen.
- **Stella:** „Stella öffnen“ (ohne zweites Login) und „Anleitung“. Steht dort „Einrichten …“, ist Stella noch nicht angebunden.
- **Postiz:** „Postiz öffnen“ und „Anleitung“, sonst „Einrichten …“.
- **Webseite:** Transkripte, Links, Analytics, Episoden-Sync, Backup, Webseite ansehen.

## Redaktionsplan (`/admin/studio`)

- **Reiter:** **Themenideen** (oben „Geplante Folgen“ mit Nummer, darunter „Ideen“), **Archiv** (erschienen), **Abgelehnt**.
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

- **OpenRouter eingerichtet:** Der Knopf erledigt alles selbst, mit dem Modell aus den Einstellungen. Kosten werden
  mitgezählt; beim Monatslimit (Standard 10 USD) ist Schluss.
- **Kopieren und einfügen:** Der Knopf kopiert einen Auftrag. Claude, ChatGPT oder Gemini öffnen, einfügen (Strg+V),
  die ganze Antwort kopieren, zurück auf der Seite einfügen, „Übernehmen“. Geht immer, auch ohne OpenRouter.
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

## Anleitungen für Stella und Postiz

Im Admin-Menü steht unter **Stella** und **Postiz** jeweils „Anleitung“ (`/admin/anleitung/stella`,
`/admin/anleitung/postiz`), in Stella selbst unter „Anleitung“. Im Schritt „Social Media“ und in Stella
auf „Zu posten“ gibt es die aufklappbare Box **„Kurz erklärt“**. Alle Texte stehen an einer Stelle:
`shared/anleitungen.ts` – wer einen Ablauf ändert, passt sie dort an.

## Beiträge an Stella übergeben (optional)

Wenn Stella angebunden ist (Anleitung: `deploy/stella.md`), steht in Schritt 5 **„An Stella senden (von Hand posten)“**.
Je Folge entsteht in Stella eine Kampagne, je Beitrag ein Beitrag, je Clip mit Video-Link ein Medium. Danach führt
**„In Stella posten“** direkt zur Liste „Zu posten“ dieser Folge: Text kopieren, Video öffnen, Plattform öffnen, posten,
„Gepostet“ drücken. Erneut senden aktualisiert, legt nichts doppelt an.

## Rückmeldung „gepostet“

Was in Stella als gepostet eingetragen oder in Postiz veröffentlicht wurde, übernimmt das Studio von selbst, sobald
ihr Schritt 5 der Folge öffnet: Der Beitrag steht dann auf „Veröffentlicht“, mit Link zum Beitrag, wenn Stella bzw.
Postiz ihn kennt. Von Hand gibt es dafür den Knopf **„Gepostet-Status holen“**. Ein Link, den ihr selbst eingetragen
habt, wird nie überschrieben, und nichts wird zurückgesetzt. Meldet Postiz einen Fehler beim Veröffentlichen, steht er
am Beitrag.

## Beiträge an Postiz übergeben (optional)

Wenn Postiz eingerichtet ist (Anleitung: `deploy/postiz.md`), steht in Schritt 5 der Knopf
**„An Postiz senden (als Entwurf)“**. Er legt jeden noch nicht übergebenen Beitrag als Entwurf im
passenden Postiz-Kanal an – mit Text, Hashtags und, wenn der Google-Drive-Link es zulässt, dem
Clip-Video. Eingeplant und veröffentlicht wird danach in Postiz („Postiz öffnen“ im Menü).

- Am Beitrag steht danach „Als Entwurf an Postiz übergeben am …“. Ein zweiter Klick legt ihn nicht
  doppelt an; dafür gibt es am Beitrag „Erneut senden“.
- Ist ein Kanal in Postiz nicht verbunden, wird der Beitrag übersprungen und das steht dabei.
- Kommt das Video nicht mit, steht „Video bitte in Postiz anhängen“. Meist hilft es, die Datei in
  Google Drive auf **„Jeder mit dem Link“** freizugeben.
- Welche Kanäle verbunden sind, zeigt **Einstellungen → Postiz**.
- Ohne Postiz funktioniert alles andere genauso wie vorher. An- und abschalten: die Variablen `POSTIZ_URL` und
  `POSTIZ_API_KEY` bei der Webseite in Coolify setzen bzw. löschen und neu deployen. Für Stella gilt dasselbe mit
  `STELLA_URL` und `STELLA_API_KEY`.

## Zahlen und Monatsbericht

Menü „Zahlen & Bericht“. Einmal im Monat die Gesamt-Statistik aus Spotify for Creators als CSV hochladen.
Auffällige Ausreißer werden markiert und nicht mitgezählt. „Als Text kopieren“ für Tobias oder die Notizen.

## Wenn etwas nicht klappt

- **Rote Meldung oben im Schritt:** Sie sagt, was fehlt (z. B. „Erst den Text der Aufnahme hochladen“).
- **Antwort aus dem Chat wird nicht übernommen:** Die komplette Antwort einfügen, auch die geschweiften Klammern.
- **Seite zeigt alte Daten:** neu laden (F5).
- **KI-Knopf gesperrt mit „Gesperrt bis zur Einwilligung“:** Im Schritt „Thema“ die Einwilligung des Gasts eintragen.
