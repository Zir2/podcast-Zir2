# Inbetriebnahme: Was eingetragen werden muss, damit alles läuft

Der Code ist fertig (Webseite mit Studio, Übergabe an Postiz und Stella, Stella als eigener Dienst,
zwei Claude-Connectoren). Diese Liste sammelt **alles, was noch eingetragen oder eingerichtet
werden muss** – in der Reihenfolge, in der es Sinn ergibt. Werte (Schlüssel, Passwörter, Adressen
von Servern) gehören **nie** in dieses Repo, sondern nur in Coolify bzw. in lokale `.env`-Dateien.

Ausführlich: [README.md](README.md) (Webseite), [stella.md](stella.md), [postiz.md](postiz.md),
[../tools/mcp-studio/README.md](../tools/mcp-studio/README.md), [../stella/mcp/README.md](../stella/mcp/README.md).

Legende: **Pflicht** = ohne geht es nicht · **empfohlen** = sonst fehlt eine Funktion · **optional**

---

## 0. Vorher entscheiden

- [ ] Wer hat Zugang zu Coolify und dem Server? (Alles ab Schritt 2.)
- [ ] Laufen Stella und/oder Postiz auf demselben Server mit? (Arbeitsspeicher vorher prüfen: `free -h`.)
- [ ] Subdomains festlegen, z. B. `stella.<domain>` und `postiz.<domain>`.
- [ ] PR nach `vps-deploy` mergen.

## 1. DNS (beim Domain-Anbieter)

| Eintrag | Wofür | |
|---|---|---|
| A-Record Testdomain (bzw. später `@` und `www`) → Coolify-Server | Webseite | Pflicht |
| A-Record `stella.<domain>` → Coolify-Server | Stella | wenn Stella |
| A-Record `postiz.<domain>` → Coolify-Server | Postiz | wenn Postiz |

## 2. Webseite (Coolify-Ressource)

**Umgebungsvariablen** (nie „Build Variable“):

| Variable | Wert | |
|---|---|---|
| `DATABASE_URL` | interne URL der Postgres-Ressource | **Pflicht** |
| `OPENROUTER_API_KEY` | Schlüssel von openrouter.ai | empfohlen (KI-Knöpfe auf dem Server; sonst nur „kopieren und einfügen“) |
| `RESEND_API_KEY` | Schlüssel von resend.com | optional (E-Mail-Hinweise) |
| `STUDIO_MAIL_FROM` | Absender, Domain bei Resend bestätigt | mit Resend |
| `STUDIO_SITE_URL` | Adresse der Webseite (für Links in Mails) | mit Resend |
| `POSTIZ_URL`, `POSTIZ_API_KEY` | Postiz-Adresse und Public-API-Schlüssel aus Postiz | wenn Postiz |
| `POSTIZ_API_URL` | nur wenn die API nicht unter `POSTIZ_URL/api/public/v1` liegt | selten |
| `STELLA_URL`, `STELLA_API_KEY` | Stella-Adresse und Projektschlüssel aus Stella | wenn Stella |
| `STELLA_SSO_SECRET` | Zufallswert, **gleich** wie bei Stella | wenn Stella |
| `STELLA_PROJECT_ID` | nur bei einem besitzerweiten Schlüssel | selten |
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

- [ ] KI: Modell (Kennung von openrouter.ai/models), Monatslimit in USD (Standard 10), Websuche an/aus
- [ ] Social-Media-Kanäle, die ihr nutzt
- [ ] Gemeinsamer Cloud-Ordner für Clip-Videos (Google Drive o. ä.)
- [ ] **Stimmprofil** mit den Abschnitten „## Patrick“ und „## Tobias“ (Blickwinkel, typische Fragen, Rolle) –
      daraus entsteht die persönliche Vorbereitung
- [ ] Prüfen: Einstellungen → Postiz / Stella zeigen „Angebunden“ (wenn eingerichtet)

## 3. Stella (eigene Coolify-Ressource, optional)

- [ ] Datenbank `stella` anlegen (im Postgres der Webseite: `createdb -U <user> stella`) und ins Postgres-Backup aufnehmen
- [ ] Ressource: Dockerfile `/stella/Dockerfile`, Base Directory `/`, Port `3000`, Healthcheck `/api/health`, Domain

| Variable | Wert | |
|---|---|---|
| `DATABASE_URL` | interne URL der Datenbank `stella` | **Pflicht** |
| `STELLA_SSO_SECRET` | derselbe Wert wie bei der Webseite | empfohlen (Einmal-Anmeldung) |
| `STELLA_STUDIO_URL` | Adresse der Webseite | mit SSO |
| `OPENROUTER_API_KEY` | wie bei der Webseite oder eigener | optional (KI-Vorschläge in Stella) |
| `OPENROUTER_MODEL` | Rückfall-Modell, z. B. ein günstiges | optional |
| ~~`STELLA_DEV_OWNER`~~ | **nie setzen** | – |

- [ ] Coolify-Terminal von Stella: `node cli.mjs owner <email>` (Besitzer anlegen) – **Pflicht**
- [ ] In Stella: Projekt „Zukunft ist relativ“ (Typ Marke) mit Markenprofil anlegen
- [ ] In Stella: Kanäle (TikTok, Instagram, Facebook, YouTube, LinkedIn, X) eintragen
- [ ] In Stella: Projekt-Einstellungen → API-Schlüssel anlegen → bei der Webseite als `STELLA_API_KEY`
- [ ] In Stella unter Admin: Monatsgrenze KI (Standard 5 USD) und Standard-Modell
- [ ] Webseite neu deployen, dann im Admin-Menü „Stella öffnen“ testen

## 4. Postiz (eigene Coolify-Ressource, optional)

- [ ] Postiz nach [postiz.md](postiz.md) installieren (eigene Subdomain, `API_LIMIT` ~100, **Volume** für Uploads)
- [ ] Entwickler-Apps bei TikTok, Meta, Google (YouTube), LinkedIn, X anlegen und deren IDs/Secrets bei **Postiz**
      eintragen (Prüfung durch TikTok/Meta kann dauern; X kostet pro Beitrag)
- [ ] Kanäle in Postiz verbinden
- [ ] Public-API-Schlüssel in Postiz erzeugen → bei der Webseite als `POSTIZ_API_KEY` (+ `POSTIZ_URL`), neu deployen

## 5. Claude-Connectoren (auf jedem eigenen PC, optional)

Je Connector einmal `npm install` und `npm run build` im Ordner, dann:

| Connector | `.env` im Ordner | Schlüssel von |
|---|---|---|
| Studio (`tools/mcp-studio`) | `STUDIO_URL`, `STUDIO_TOKEN` | `node cli.mjs studio-token <email> Connector` (Coolify-Terminal der Webseite) |
| Stella (`stella/mcp`) | `STELLA_URL`, `STELLA_TOKEN` | Stella → Projekt-Einstellungen oder Admin → API-Schlüssel |

- [ ] In Claude Desktop (Einstellungen → Entwickler → Konfiguration bearbeiten) bzw. Gemini CLI
      (`%USERPROFILE%\.gemini\settings.json`) unter `mcpServers` je einen Eintrag mit
      `"command": "node"` und dem Pfad zu `dist/index.js` – dann das Programm neu starten.

## 6. Arbeitsabläufe, die einmal eingerichtet sein müssen

- [ ] Google Drive: Clip-Videos auf **„Jeder mit dem Link“** freigeben (sonst kommt das Video nicht nach Postiz
      und öffnet für die andere Person nicht)
- [ ] Transkription auf dem PC: `tools/transkription/Transkribieren.cmd` einmal ausführen (Einrichtung beim ersten Mal)
- [ ] Einmal im Monat: Statistik aus Spotify for Creators als CSV unter „Zahlen & Bericht“ hochladen

## 7. Erste echte Tests

- [ ] Login von Patrick und Tobias getrennt; Ampel zu zweit → Folgennummer kommt automatisch
- [ ] Persönliche Vorbereitung mit OpenRouter für beide
- [ ] Folge an Stella senden → in Stella „Zu posten“ → wirklich posten → „Gepostet“ → im Studio Schritt 5 steht „Veröffentlicht“
- [ ] Folge an Postiz senden (wenn eingerichtet) → Entwurf mit Video? → nach Veröffentlichung Status im Studio
- [ ] Connector: „Zeig mir alle offenen Themenvorschläge“
- [ ] Am Handy: Studio und Stella einmal bedienen

## 8. Umzug von Bolt (wenn die Bolt-Subscription ausläuft)

Ablauf in [README.md](README.md#umstellung-von-bolt): letztes Backup ziehen, einspielen, DNS umstellen,
Bolt von GitHub trennen, `vps-deploy` nach `main` mergen, Coolify auf `main` umstellen. Danach
`STELLA_STUDIO_URL` und `STUDIO_SITE_URL` auf die www-Domain ändern und `zir.torinea.com` aus
`NOINDEX_HOSTS` entfernen.
