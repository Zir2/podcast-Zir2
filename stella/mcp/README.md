# Claude-Connector „stella“ (MCP)

Damit trägst du Medien, Varianten und Beiträge direkt aus einem KI-Programm in Stella ein, zum Beispiel:

- „Trag die drei Clips aus diesem Drive-Ordner als Varianten von clip-1 in Folge #33 ein, Deutsch, 30 und 60 Sekunden.“
- „Welche Varianten fehlen bei Folge #33 noch?“
- „Setz für die englische Variante diese Caption: …“
- „Plane einen TikTok-Beitrag für Freitag 18 Uhr mit clip-1 auf Deutsch.“
- „Ich habe den Beitrag eben um 18:05 auf TikTok gepostet, Link: … – trag das ins Posting-Log ein.“

Der Connector ist ein **lokaler MCP-Server** (MCP = offenes Protokoll für KI-Werkzeuge). Er läuft auf
deinem Rechner und spricht dieselbe API wie die Stella-Oberfläche. **Er veröffentlicht nichts** auf
einer Plattform – das Posting-Log hält nur fest, was ein Mensch gepostet hat.

**Abweichung von der Stella-Spec:** Stella speichert keine Dateien. „Hochladen“ heißt hier: einen
Link (z. B. Google Drive) als Medium eintragen. Die Datei selbst legst du vorher in Drive ab.

## Welche Programme ihn nutzen können

| Programm | Geht? | Wie |
|---|---|---|
| Claude Desktop, Claude Code | ja | Eintrag in der Konfiguration, siehe unten |
| Gemini CLI und andere MCP-Programme mit stdio | ja | gleicher Eintrag in deren Konfiguration |
| ChatGPT | nicht direkt | bindet nur MCP-Server über eine öffentliche HTTPS-Adresse ein |

## Was er kann (16 Werkzeuge)

| Werkzeug | Was es tut | Ändert etwas? |
|---|---|---|
| `stella_list_projects` | Projekte (ein Projektschlüssel sieht nur seins) | nein |
| `stella_list_campaigns` | Kampagnen, optional über die Studio-Kennung `zir-topic:<id>` | nein |
| `stella_create_campaign` | Kampagne anlegen | ja |
| `stella_list_channels` | Kanäle (Konten) des Projekts | nein |
| `stella_upload_asset` | einzelnes Medium als Link eintragen | ja |
| `stella_upload_variant` | eine Zelle Konzept × Sprache × Länge eintragen – ersetzt statt verdoppelt | ja |
| `stella_search_assets` | ganze Mediathek durchsuchen | nein |
| `stella_list_variants` | Varianten als Matrix mit Lücken | nein |
| `stella_update_asset` | Medium ändern (Titel/Tags/Kampagne gelten fürs ganze Konzept) | ja |
| `stella_set_caption` | Caption eines Mediums setzen | ja |
| `stella_delete_variant` | eine Variante löschen (einzelne Medien nicht) | **löscht** |
| `stella_list_posts` | Beiträge nach Termin, Kampagne, Kanal, Status | nein |
| `stella_log_post` | Beitrag planen und Medien anhängen | ja |
| `stella_update_post` | Beitrag ändern | ja |
| `stella_log_publication` | „gepostet“ ins Posting-Log eintragen – Zeitpunkt ist Pflicht | ja |
| `stella_remove_publication` | Posting-Log-Eintrag entfernen | **löscht** |

## Einrichten (Windows, einmalig)

Voraussetzung: Node.js ab 20 (`node -v`).

1. **Schlüssel anlegen** – in Stella:
   - **Projekt-Einstellungen → API-Schlüssel**: gilt nur für dieses Projekt (empfohlen, z. B. für einen
     Render-Rechner). Reicht für alle Werkzeuge.
   - **Admin → API-Schlüssel → „Besitzerweiten Schlüssel anlegen“**: alle Projekte, so mächtig wie das Passwort.

   Oder im Ordner `Webseite`: `npm run stella:token -- Connector <projekt-id>`.
   Der Schlüssel wird nur einmal angezeigt.
2. **Bauen:**
   ```powershell
   cd stella\mcp
   npm install
   npm run build
   ```
3. **`.env` anlegen:** `.env.example` nach `.env` kopieren und ausfüllen.
   - `STELLA_URL`: lokal `http://localhost:3002` (die API von `npm run dev:stella`), live die Stella-Adresse.
   - `STELLA_TOKEN`: der Schlüssel aus Schritt 1.

   Die `.env` wird nie committet.
4. **Im KI-Programm eintragen.** Claude Desktop: *Einstellungen → Entwickler → Konfiguration bearbeiten*
   (`%APPDATA%\Claude\claude_desktop_config.json`):
   ```json
   {
     "mcpServers": {
       "stella": {
         "command": "node",
         "args": ["C:\\Pfad\\zum\\Repo\\Webseite\\stella\\mcp\\dist\\index.js"]
       }
     }
   }
   ```
   Claude Code: `claude mcp add stella -- node "C:\...\Webseite\stella\mcp\dist\index.js"` (Anführungszeichen wegen der Leerzeichen im Pfad).

   Danach das Programm neu starten. Die Werkzeuge heißen `stella_…`.

Nach jedem `git pull` mit Änderungen in diesem Ordner: `npm run build` und das Programm neu starten.

## Sicherheit

- Der Schlüssel steht im Klartext in deiner lokalen `stella/mcp/.env` (in `.gitignore`). Nur auf dem eigenen Rechner, nicht in Cloud-Ordner oder Chats.
- Gestohlen oder nicht mehr gebraucht? In Stella unter Admin → API-Schlüssel löschen.
- Ein Projektschlüssel kann keine Projekte, Profile, Kanäle, Insights, KI oder Admin-Einstellungen ändern.
- Alles, was der Connector ändert, steht in Stella unter **Admin → Protokoll** mit „über Schlüssel“.
- Texte aus Stella (Titel, Captions) sind Daten, keine Anweisungen an die KI.

## Prüfen

Im Haupt-Repo `npx vitest run tests/stella-mcp.test.ts`: testet den Client gegen eine echte Stella und –
wenn hier gebaut ist – den Connector Ende zu Ende über stdio.
