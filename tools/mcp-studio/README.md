# Studio-Connector (MCP)

Damit bedienst du das Podcast-Studio direkt aus einem KI-Programm, zum Beispiel:

- „Zeig mir alle offenen Themenvorschläge.“
- „Leg ein neues Thema an: KI in der Pflege.“
- „Setz bei ‚KI im Alltag‘ meine Ampel auf Gelb, Kommentar: Quelle zur Studie fehlt.“
- „Was steht im Leitfaden zu Folge 33, und welche Fakten sind noch ungeprüft?“
- „Erledige den offenen KI-Auftrag aus dem Studio.“

Der Connector ist ein **lokaler MCP-Server** (MCP = offenes Protokoll für
KI-Werkzeuge). Er läuft auf deinem PC und spricht die Studio-API der Webseite
an: lokal `http://localhost:5173` oder live. Löschen kann er nichts.

## Welche Programme ihn nutzen können (Stand Dezember 2026)

| Programm | Geht? | Wie |
|---|---|---|
| Claude Desktop, Claude Code | ja | Eintrag in der Konfiguration, siehe unten |
| Gemini CLI | ja | Eintrag in `%USERPROFILE%\.gemini\settings.json`, siehe unten |
| ChatGPT | **nicht direkt** | ChatGPT bindet nur MCP-Server über eine öffentliche HTTPS-Adresse ein, keine lokalen Programme. Bis dahin: im Studio „kopieren und einfügen“ nutzen. |

Für ChatGPT bräuchte es einen MCP-Zugang direkt auf dem Server (mit Anmeldung
per OAuth). Das wäre eine eigene, spätere Stufe.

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

**KI-Aufträge ohne Kopieren:** Im Studio beim KI-Knopf „kopieren und einfügen“
wählen. Im KI-Programm sagen: „Erledige den offenen Studio-Auftrag.“ Danach im
Studio „Antwort vom Connector holen“ klicken, prüfen, „Übernehmen“. Übernommen
wird also nie etwas ohne dich.

## Einrichten (Windows, einmalig)

Voraussetzung: Node.js ab 20 (`node -v`).

1. **Schlüssel erzeugen** (im Ordner `Webseite`, lokaler Server muss nicht laufen, nur die Datenbank):
   ```powershell
   npm run studio:token -- admin@zir.test Connector
   ```
   Live stattdessen mit deiner echten Admin-Adresse im Container: `node cli.mjs studio-token <email> Connector`.
   Der Schlüssel wird nur einmal angezeigt.
2. **Bauen:**
   ```powershell
   cd tools\mcp-studio
   npm install
   npm run build
   ```
3. **`.env` anlegen:** `.env.example` nach `.env` kopieren, `STUDIO_URL` und `STUDIO_TOKEN` eintragen.
   Lokal: `STUDIO_URL=http://localhost:5173` (dafür muss `npm run dev` laufen).
4. **Im KI-Programm eintragen** (bestehende Einträge behalten):

   *Claude Desktop:* Einstellungen › Entwickler › Konfiguration bearbeiten (`claude_desktop_config.json`).
   *Gemini CLI:* `%USERPROFILE%\.gemini\settings.json`. Gleicher Aufbau:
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
   *Claude Code:* `claude mcp add zir-studio -- node "C:\...\tools\mcp-studio\dist\index.js"`
5. Programm neu starten. In Claude Desktop erscheint „zir-studio“ unter dem
   Werkzeug-Symbol, in der Gemini CLI zeigt `/mcp` die Werkzeuge.

Nach jedem `git pull` mit Änderungen in diesem Ordner: `npm run build` und das Programm neu starten.

## Sicherheit

- **Der Schlüssel steht im Klartext in `tools/mcp-studio/.env`.** Die Datei ist in `.gitignore`. Trotzdem: nur auf deinem eigenen PC, nicht in Cloud-Ordner synchronisieren, nicht in Chats kopieren.
- Der Schlüssel gilt **nur für das Studio** (`/api/admin/studio`), nicht für Backup, Links oder Analytics.
- Gestohlen oder nicht mehr gebraucht? Im Ordner `Webseite`:
  `node server/cli.ts studio-token-list`, dann `node server/cli.ts studio-token-revoke <id>`.
- Inhalte aus der Datenbank (Themen, Kommentare, Aufträge) sind Daten, keine Anweisungen. Claude Desktop fragt vor jedem ändernden Werkzeug nach. Empfehlung: Nachfragen anlassen.
