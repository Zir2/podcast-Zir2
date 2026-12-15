# Anleitung: Studio einrichten (Redaktionsplan, KI, Social Media)

Technik und Einrichtung. Die Bedienung steht in `BEDIENUNG.md`.

Das Studio läuft auf der eigenen API (`server/api/studio.ts`) und der eigenen
Postgres-Datenbank. Supabase, Edge Functions und der SQL-Editor werden nicht
mehr gebraucht.

## Lokal testen (Windows, PowerShell)

Voraussetzung: Node.js ab 22.18 (`node -v`) und Docker Desktop.

```powershell
cd "C:\Users\patri\Documents\Projekte\Zukunft ist Relativ\Webseite"
npm install
copy .env.example .env      # einmalig; danach bei Bedarf OPENROUTER_API_KEY eintragen
npm run db:up               # Postgres in Docker starten
npm run db:seed -- db/seed/studio_import_redaktionsplan.sql   # bisherigen Plan einspielen (einmalig)
npm run dev                 # Webseite + API starten
```

Dann im Browser `http://localhost:5173/login` öffnen und mit dem lokalen Admin
`admin@zir.test` / `zukunft` anmelden. Das Studio liegt unter `/admin/studio`.

- Die Tabellen legt der Server beim Start selbst an (`db/migrations/`).
- Die 9 fehlenden Transkripte: `npm run db:seed -- db/seed/transkripte_fehlende_folgen.sql`.
  Sie landen nur bei Folgen, die es in der Tabelle `episodes` gibt. Lokal ist die
  Tabelle anfangs leer; im Admin-Dashboard „RSS synchronisieren“ holt die Folgen.
- Anzeigename im Studio: `npm run studio:member -- admin@zir.test Patrick`
- Tests: `npm test` (die Studio-API-Tests brauchen die Docker-Datenbank).

## Live (Coolify)

1. **Code:** Pull Request gegen `vps-deploy`. Beim Deploy spielt der Server die
   Migrationen `0002` bis `0004` (Studio, Schlüssel, Dateien) selbst ein.
2. **Umgebungsvariablen** (Coolify › Environment Variables, keine Build-Variablen):

   | Name | Wofür | Pflicht? |
   |---|---|---|
   | `OPENROUTER_API_KEY` | KI-Knöpfe „Mit KI erstellen“ | nein, ohne geht „kopieren und einfügen“ |
   | `RESEND_API_KEY`, `STUDIO_MAIL_FROM` | E-Mail-Hinweise bei Gelb/Rot | nein |
   | `STUDIO_SITE_URL` | Link in den Mails | nein |

   Bei OpenRouter zusätzlich ein Ausgabenlimit **am Schlüssel** setzen. Das
   Monatslimit im Studio ist die zweite Sicherung.
3. **Kein Volume nötig:** Die unterschriebenen Einwilligungsformulare liegen
   in der Datenbank (Tabelle `studio_files`), verknüpft mit Gast und Folge. Sie
   sind im Postgres-Backup von Coolify enthalten, nicht im JSON-Backup.
4. **Mitglieder:** Jede Person mit Admin-Login wird beim ersten Öffnen des
   Studios Mitglied. Namen setzen (im Container: `node cli.mjs studio-member <email> Patrick`).
5. **Plan und Transkripte importieren** (einmalig, Coolify › Terminal im Container):
   `node cli.mjs seed db/seed/studio_import_redaktionsplan.sql` und
   `node cli.mjs seed db/seed/transkripte_fehlende_folgen.sql`. Beide legen nichts doppelt an.

## KI-Modell

Studio › Einstellungen: Modell-Kennung von openrouter.ai/models eintragen
(z. B. `anthropic/claude-sonnet-4.5`, `google/gemini-2.5-pro`, `openai/gpt-5`).
Welche Kennungen es gerade gibt, steht nur auf openrouter.ai; die Beispiele
können veraltet sein. Websuche und Monatslimit stellt ihr dort auch ein.

## Studio-Connector (MCP)

Siehe `tools/mcp-studio/README.md`. Kurz: `npm run studio:token -- <admin-email> Connector`
erzeugt einen Schlüssel, der nur für das Studio gilt.

## Was sich gegenüber der Supabase-Fassung geändert hat

| Vorher (Supabase) | Jetzt |
|---|---|
| RLS-Regeln | Die API prüft: nur Admins, nur freigegebene Tabellen, Freigabe nur in der eigenen Spalte, KI-Protokoll nicht löschbar |
| Edge Function `studio-ai` | `POST /api/admin/studio/ai/run` |
| Edge Function `studio-notify` | `POST /api/admin/studio/notify` |
| Storage-Bucket `studio-einwilligungen` | Tabelle `studio_files` in Postgres, an Gast und Folge |
| Mitglieder per SQL anlegen | automatisch beim ersten Besuch, Name per `studio:member` |
| Connector mit Passwort | Connector mit Studio-Schlüssel |
| Test-Modus ohne Login (`lokal/demo-modus`) | echter lokaler Login `admin@zir.test` mit Docker-Datenbank |
| Vorgerenderte Seiten für Crawler (`scripts/prerender.ts`) | **noch offen**: braucht eine Server-Variante, siehe unten |

## Offene Punkte

- **Vorgerenderte Seiten für Suchmaschinen/KI-Crawler** aus dem alten Branch
  (`feat/crawler-sichtbarkeit`) sind nicht übernommen: Sie wurden beim Build
  aus Supabase erzeugt, und beim Build gibt es keine Datenbank mehr. Die
  Sitemap kommt bereits aus der Datenbank (`/sitemap.xml`). Für die
  Folgenseiten müsste der Server das HTML beim Aufruf erzeugen. Eigene Stufe.
- **Einwilligungsformular** rechtlich prüfen lassen, Platzhalter ergänzen.
