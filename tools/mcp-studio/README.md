# Claude-Connector für das Studio

Damit kannst du das Podcast-Studio direkt aus der Claude-Desktop-App bedienen, zum Beispiel:

- „Zeig mir alle offenen Themenvorschläge.“
- „Leg ein neues Thema an: KI in der Pflege.“
- „Setz bei ‚KI im Alltag‘ meine Ampel auf Gelb, Kommentar: Quelle zur Studie fehlt.“
- „Was steht im Leitfaden zu Folge 33, und welche Fakten sind noch ungeprüft?“
- „Erledige den offenen KI-Auftrag aus dem Studio.“

Der Connector läuft nur auf deinem PC und meldet sich mit deinem normalen Studio-Login an. Er darf genau das, was du auch im Browser darfst. Löschen kann er nichts.

## Was er kann

| Werkzeug | Was es tut | Ändert etwas? |
|---|---|---|
| `studio_themen_liste` | Themen mit Status und Ampeln auflisten, filtern, suchen | nein |
| `studio_thema_details` | Ein Thema mit Leitfaden, Fakten, Ampel-Kommentaren | nein |
| `studio_thema_anlegen` | Neuen Vorschlag anlegen | ja |
| `studio_thema_aendern` | Titel, Zusammenfassung, Notizen, Termine ändern | ja |
| `studio_freigabe_setzen` | Deine eigene Ampel setzen | ja |
| `studio_ki_auftrag_lesen` | Offene „Kopieren und Einfügen“-Aufträge lesen | nein |
| `studio_ki_antwort_hinterlegen` | Antwort zu so einem Auftrag speichern | ja |

**KI-Aufträge ohne Kopieren:** Im Studio beim KI-Knopf „kopieren und einfügen“ wählen. In Claude sagen: „Erledige den offenen Studio-Auftrag.“ Danach im Studio „Antwort vom Connector holen“ klicken, kurz prüfen und „Übernehmen“. Übernommen wird also nie etwas ohne dich.

## Einrichten (Windows, einmalig)

Voraussetzung: Node.js ist installiert (`node -v` in PowerShell zeigt eine Version ab 20).

1. In PowerShell in den Ordner wechseln und bauen:
   ```powershell
   cd "C:\Users\patri\Documents\Projekte\Zukunft ist Relativ\Webseite\tools\mcp-studio"
   npm install
   npm run build
   ```
2. `.env.example` kopieren nach `.env` und ausfüllen (Supabase-Adresse, Anon-Key, dein Studio-Login).
3. In Claude Desktop: **Einstellungen › Entwickler › Konfiguration bearbeiten**. Das öffnet `claude_desktop_config.json`. Dort eintragen (bestehende Einträge behalten):
   ```json
   {
     "mcpServers": {
       "zir-studio": {
         "command": "node",
         "args": ["C:\\Users\\patri\\Documents\\Projekte\\Zukunft ist Relativ\\Webseite\\tools\\mcp-studio\\dist\\index.js"]
       }
     }
   }
   ```
4. Claude Desktop ganz beenden (auch im Infobereich unten rechts) und neu starten. Unter dem Werkzeug-Symbol im Eingabefeld erscheint „zir-studio“.

Nach jedem `git pull` mit Änderungen in diesem Ordner: `npm run build` und Claude Desktop neu starten.

## Sicherheit

- **Dein Passwort steht im Klartext in `tools/mcp-studio/.env`.** Die Datei ist in `.gitignore` und landet nicht im Repo. Trotzdem: nur auf deinem eigenen PC, nicht in Cloud-Ordner synchronisieren, und das Passwort nicht zusätzlich in `claude_desktop_config.json` schreiben.
- Kein `service_role`: Die Datenbank-Regeln (RLS) gelten wie im Browser.
- Inhalte aus der Datenbank (Themen, Kommentare, Aufträge) behandelt Claude als Daten, nicht als Anweisungen. Claude Desktop fragt vor jedem ändernden Werkzeug nach, solange du das nicht abschaltest. Empfehlung: Nachfragen anlassen.
- Später für mehr Komfort möglich: als `.mcpb`-Paket mit Passwort-Abfrage bei der Installation, dann ohne `.env`-Datei.
