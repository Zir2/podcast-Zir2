# Inbetriebnahme: Was eingetragen werden muss, damit alles läuft

Der Code ist fertig (Webseite mit Studio, ein Claude-Connector). Diese Liste sammelt **alles, was noch eingetragen oder eingerichtet
werden muss** – in der Reihenfolge, in der es Sinn ergibt. Werte (Schlüssel, Passwörter, Adressen
von Servern) gehören **nie** in dieses Repo, sondern nur in Coolify bzw. in lokale `.env`-Dateien.

Ausführlich: [README.md](README.md) (Webseite),
[../tools/mcp-studio/README.md](../tools/mcp-studio/README.md).

Legende: **Pflicht** = ohne geht es nicht · **empfohlen** = sonst fehlt eine Funktion · **optional**

---

## 0. Vorher entscheiden

- [ ] Wer hat Zugang zu Coolify und dem Server? (Alles ab Schritt 2.)
- [ ] PR nach `vps-deploy` mergen.

## 1. DNS (beim Domain-Anbieter)

| Eintrag | Wofür | |
|---|---|---|
| A-Record Testdomain (bzw. später `@` und `www`) → Coolify-Server | Webseite | Pflicht |

## 2. Webseite (Coolify-Ressource)

**Umgebungsvariablen** (nie „Build Variable“):

| Variable | Wert | |
|---|---|---|
| `DATABASE_URL` | interne URL der Postgres-Ressource | **Pflicht** |
| `OPENROUTER_API_KEY` | Schlüssel von openrouter.ai | empfohlen (KI-Knöpfe auf dem Server; sonst nur „kopieren und einfügen“) |
| `RESEND_API_KEY` | Schlüssel von resend.com | optional (E-Mail-Hinweise) |
| `STUDIO_MAIL_FROM` | Absender, Domain bei Resend bestätigt | mit Resend |
| `STUDIO_SITE_URL` | Adresse der Webseite (für Links in Mails) | mit Resend |
| `STUDIO_SOCIAL_WEBHOOK_URL`, `STUDIO_SOCIAL_WEBHOOK_SECRET` | eigener Webhook (n8n o. ä.) | optional |
| `RSS_SYNC_SCHEDULE=off` | nur auf einer zweiten Testinstanz | optional |
| ~~`DEV_ADMIN`~~ | **nie setzen** | – |

Zufallswert erzeugen: `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`

**Einmal im Coolify-Terminal der Webseite** (nach dem ersten Deploy):

- [ ] **Studio-Daten vom eigenen PC übertragen**, falls bisher lokal geplant wurde: lokal unter `/admin/backup`
      die Sicherung herunterladen und auf dem Server einspielen ([README.md](README.md) Schritt 7). Die Sicherung
      enthält das Studio; Einwilligungsformulare (`studio_files`) sind nicht darin und müssen neu hochgeladen werden.
- [ ] Daten der Live-Seite einspielen (Backup von Bolt/Supabase), spätestens beim Umzug. Ältere Sicherungen ohne
      Studio lassen das Studio auf dem Server unangetastet.
- [ ] `node cli.mjs admin-password <email>` – für **jede** Person, die in den Admin soll – **Pflicht**
- [ ] `node cli.mjs studio-member <email> <Name>` – Anzeigename je Person (für Ampel, Vorbereitung, Protokoll) – empfohlen
- [ ] `node cli.mjs seed db/seed/studio_import_redaktionsplan.sql` – bisheriger Redaktionsplan (legt nichts doppelt an); überflüssig, wenn die eigene Sicherung eingespielt wurde
- [ ] Postgres-Backup in Coolify einschalten (täglich, am besten mit S3-Ziel) – **Pflicht**

**Im Studio unter Einstellungen** (im Browser):

- [ ] KI: unter *Einstellungen → KI* kostenlose Modelle abrufen und zwei oder drei hinzufügen
- [ ] Social-Media-Kanäle, die ihr nutzt
- [ ] Gemeinsamer Cloud-Ordner für Clip-Videos (Google Drive o. ä.)
- [ ] **Stimmprofil** mit den Abschnitten „## Patrick“ und „## Tobias“ (Blickwinkel, typische Fragen, Rolle) –
      daraus entsteht die persönliche Vorbereitung

## 3. Claude-Connector (auf jedem eigenen PC, optional)

Einmal `npm install` und `npm run build` im Ordner, dann:

| Connector | `.env` im Ordner | Schlüssel von |
|---|---|---|
| Studio (`tools/mcp-studio`) | `STUDIO_URL`, `STUDIO_TOKEN` | `node cli.mjs studio-token <email> Connector` (Coolify-Terminal der Webseite) |

- [ ] In Claude Desktop (Einstellungen → Entwickler → Konfiguration bearbeiten) bzw. Gemini CLI
      (`%USERPROFILE%\.gemini\settings.json`) unter `mcpServers` einen Eintrag mit
      `"command": "node"` und dem Pfad zu `dist/index.js` – dann das Programm neu starten.

## 4. Arbeitsabläufe, die einmal eingerichtet sein müssen

- [ ] Google Drive: Clip-Videos auf **„Jeder mit dem Link“** freigeben (sonst
      öffnet das Video für die andere Person nicht)
- [ ] Transkription auf dem PC: `tools/transkription/Transkribieren.cmd` einmal ausführen (Einrichtung beim ersten Mal)
- [ ] Einmal im Monat: Statistik aus Spotify for Creators als CSV unter „Zahlen“ hochladen

## 5. Erste echte Tests

- [ ] Login von Patrick und Tobias getrennt; Ampel zu zweit → Folgennummer kommt automatisch
- [ ] Persönliche Vorbereitung mit OpenRouter für beide
- [ ] Connector: „Zeig mir alle offenen Themenvorschläge“
- [ ] Am Handy: Studio einmal bedienen

## 6. Umzug von Bolt (wenn die Bolt-Subscription ausläuft)

Ablauf in [README.md](README.md#umstellung-von-bolt): letztes Backup ziehen, einspielen, DNS umstellen,
Bolt von GitHub trennen, `vps-deploy` nach `main` mergen, Coolify auf `main` umstellen. Danach
`STUDIO_SITE_URL` auf die www-Domain ändern und `zir.torinea.com` aus
`NOINDEX_HOSTS` entfernen.
