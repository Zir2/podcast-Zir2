# Zukunft ist relativ — Website

Website des Podcasts „Zukunft ist relativ": https://www.zukunft-ist-relativ.de

> **Dieses Repo ist öffentlich.** Keine Zugangsdaten, Server-IPs oder internen
> Absprachen committen. Zugänge laufen über Einladungen, siehe [Zugänge](#zugänge).

Regeln und bekannte Fallstricke stehen in [AGENTS.md](AGENTS.md) — bitte vor
der ersten Änderung lesen.

---

## Aktueller Stand (Dezember 2026)

Die Seite zieht von Bolt auf einen eigenen Server um:

| | Branch | Hosting | Datenbank | Domain |
|---|---|---|---|---|
| **Live** | `main` | Bolt | Supabase Cloud | www.zukunft-ist-relativ.de |
| **Neu** | `vps-deploy` | Docker-Container auf Coolify | eigenes Postgres | zir.torinea.com (Test, `noindex`) |

Umgestellt wird, wenn die Bolt-Subscription ausläuft. Der Ablauf steht in
[deploy/README.md](deploy/README.md#umstellung-von-bolt).

**Neue Arbeit von `vps-deploy` abzweigen, nicht von `main`.** Die beiden
Branches haben inzwischen verschiedene Backends: `main` spricht mit Supabase,
`vps-deploy` mit der eigenen API.

---

## Stack

- **Frontend:** Vite 6, React 18, TypeScript, Tailwind CSS 3, React Router 7 (Single-Page-App)
- **Backend:** eigene API in `server/` — Node 24, [Hono](https://hono.dev), [Drizzle ORM](https://orm.drizzle.team) auf [postgres.js](https://github.com/porsager/postgres)
- **Datenbank:** PostgreSQL 17
- **Produktion:** ein Docker-Container auf Coolify; Node liefert Seite und API
  aus, Postgres ist eine eigene Coolify-Ressource

```
Browser ──► Coolify-Proxy (TLS) ──► Container :3000 ──► Postgres
                                     ├─ /api/*        API
                                     ├─ /sitemap.xml  aus der Datenbank
                                     └─ alles andere  Vite-Bundle (dist/)
```

## Server zum Laufen bringen

Stand mit Studio und neuem Admin-Bereich: Branch **`vps-deploy-studio`**, bis er
in `vps-deploy` gemergt ist.

### A. Auf dem eigenen Rechner

Du brauchst **Node 24** und **Docker** (Docker Desktop muss laufen).

**1. Holen und installieren**

```bash
git clone https://github.com/herbtobias/podcast-website.git
```

```bash
cd podcast-website
```

```bash
git switch vps-deploy-studio
```

```bash
cp .env.example .env
```

```bash
npm ci
```

Die `.env` passt ohne Änderung zur lokalen Datenbank. Hast du schon eine eigene,
überspring das `cp`.

**2. Datenbank starten** (Postgres in Docker, Port 54329)

```bash
npm run db:up
```

**3. Server starten**

```bash
npm run dev
```

Seite: http://localhost:5173, Anmeldung unter http://localhost:5173/login mit
`admin@zir.test` / `zukunft`. Die Tabellen legt der Server beim Start selbst an,
den lokalen Admin auch. Beenden mit `Ctrl+C`; die Datenbank läuft weiter
(`docker compose stop db` hält sie an, die Daten bleiben).

**4. Daten füllen** (nur beim ersten Mal): siehe
[Datenbank einrichten](#datenbank-einrichten).

**Produktionsnah testen** (derselbe Container wie auf dem Server):

```bash
docker compose up --build
```

Läuft dann auf http://localhost:8080. Ist der Port belegt:

```bash
WEB_PORT=8081 docker compose up --build
```

### B. Auf dem Server (Coolify)

Coolify baut aus GitHub. Was nicht committet **und** gepusht ist, kommt dort
nicht an.

1. **Datenbank:** *New Resource* → PostgreSQL 17. Die **interne** Verbindungs-URL
   kopieren, unter *Backups* einen täglichen Plan einschalten.
2. **App:** *New Resource* → Public Repository →
   `https://github.com/herbtobias/podcast-website`, Branch `vps-deploy-studio`
   (nach dem Merge `vps-deploy`), Build Pack **Dockerfile**, *Ports Exposes* `3000`.
3. **Variable:** `DATABASE_URL` = interne URL aus Schritt 1, **ohne** Haken
   „Build Variable“. Mehr ist nicht Pflicht; die Studio-Variablen stehen
   [unten](#umgebungsvariablen). `DEV_ADMIN` auf dem Server **nie** setzen.
4. **Domain** (vorerst die Testdomain) eintragen, Healthcheck `/healthz` auf
   Port `3000`.
5. **Deploy.** Im Log steht am Ende `Server laeuft auf http://localhost:3000`.
6. **Daten und Admin** einrichten: siehe
   [Datenbank auf dem Server](#datenbank-auf-dem-server-coolify). Die Reihenfolge
   zählt, erst die Daten, dann das Passwort.
7. **Prüfen:** `/healthz` antwortet `ok`, `/api/episodes` liefert die Folgen,
   `/login` funktioniert.

Alles Optionale (KI-Schlüssel, E-Mail, Connector) steht in der
[Checkliste zur Inbetriebnahme](deploy/inbetriebnahme.md).

### KI einrichten

Ohne Einrichtung kopieren die KI-Knöpfe einen Auftrag, den du in Claude, ChatGPT
oder Gemini einfügst. Soll der Server selbst antworten:

1. Schlüssel unter https://openrouter.ai/keys erzeugen. Guthaben ist nicht nötig.
2. Als `OPENROUTER_API_KEY` eintragen: lokal in `.env`, dann `npm run dev` neu
   starten; in Coolify als Umgebungsvariable der App, dann neu deployen.
3. Im Studio unter *Einstellungen → KI* auf **Bei OpenRouter abrufen**, ein Modell
   **hinzufügen**. Das erste ist gleich aktiv.

Angeboten und aufgerufen werden nur kostenlose Textmodelle; der Preis wird vor
jedem Aufruf geprüft. Ist das aktive Modell überlastet, springen die anderen der
Liste ein, deshalb lohnen zwei oder drei. Höchstens 45 Aufrufe am Tag. Eine
Websuche gibt es nicht. Kostenlose Anbieter dürfen Eingaben oft speichern oder
zum Training nutzen, und Transkripte und Gastnamen gehen mit.

### Wenn es nicht läuft

| Meldung oder Symptom | Ursache |
|---|---|
| `Cannot connect to the Docker daemon` | Docker Desktop ist nicht gestartet |
| `ECONNREFUSED` beim Start | Datenbank läuft nicht: `npm run db:up` |
| `EADDRINUSE` | Port 3001 oder 5173 belegt, meist läuft `npm run dev` schon |
| 502 Bad Gateway in Coolify | *Ports Exposes* ist nicht `3000` |
| Seite ist leer | noch keine Daten, siehe [Datenbank einrichten](#datenbank-einrichten) |

## Datenbank einrichten

PostgreSQL 17. **Tabellen legst du nie von Hand an:** Der Server spielt beim
Start alle fehlenden Dateien aus `db/migrations/` ein und merkt sich in
`drizzle.__drizzle_migrations`, welche schon gelaufen sind. Zu tun bleibt: Datenbank
bereitstellen, Daten füllen, Zugänge anlegen.

### Datenbank lokal

**1. Starten.** Docker Desktop muss laufen.

```bash
npm run db:up
```

Das startet Postgres aus `docker-compose.yaml`: `localhost:54329`, Datenbank,
Benutzer und Passwort jeweils `zir`. Die Daten liegen im Docker-Volume `zir-db`
und bleiben nach einem Neustart erhalten.

**2. Verbindung eintragen.** In `.env` (aus `.env.example` kopiert) steht schon:

```
DATABASE_URL=postgres://zir:zir@localhost:54329/zir
```

**3. Tabellen anlegen.** Passiert bei `npm run dev` von selbst, einzeln geht es so:

```bash
npm run db:migrate
```

**4. Daten füllen**, entweder A oder B.

**A. Aus einer Sicherung** (Datei von `/admin/backup`, auch aus der Supabase-Zeit):

```bash
npm run db:import -- ~/Downloads/zir-backup-....json --replace
```

`--replace` ersetzt den Inhalt aller Tabellen, die in der Datei stehen. Nötig ist
es, sobald dort schon etwas drin ist, etwa der Test-Admin nach dem ersten
`npm run dev`. Passwörter stehen nicht in der Sicherung.

**B. Ohne Sicherung:** `npm run dev` starten, anmelden und unter
`/admin/sync-episodes` den RSS-Abgleich laufen lassen. Danach bei Bedarf in einem
zweiten Terminal:

```bash
npm run db:seed -- db/seed/studio_import_redaktionsplan.sql
```

```bash
npm run db:seed -- db/seed/transkripte_fehlende_folgen.sql
```

Die Transkripte brauchen die Folgen aus dem Abgleich. Beide Dateien legen nichts
doppelt an. Nach A sind sie nur nötig, wenn die Sicherung älter als das Studio
ist.

**5. Anmelden.** `admin@zir.test` / `zukunft` legt der Server bei jedem Start von
`npm run dev` an. Nach einem Import also gegebenenfalls neu starten.

**6. Nachsehen**, ob alles da ist:

```bash
docker compose exec db psql -U zir -d zir -c "select count(*) from episodes"
```

**Von vorn anfangen.** Das löscht die lokale Datenbank samt allen Daten
unwiderruflich:

```bash
docker compose down -v
```

### Datenbank auf dem Server (Coolify)

**1. Anlegen.** Im selben Projekt und auf demselben Server wie die App:
*New Resource* → **PostgreSQL**, Version 17, starten.

**2. Sicherung einschalten.** Bei der Datenbank unter *Backups* einen täglichen
Plan anlegen, am besten mit S3-Ziel. Nur darin sind auch die hochgeladenen
Einwilligungen enthalten.

**3. Verbinden.** Die **interne** URL der Datenbank kopieren und bei der App als
`DATABASE_URL` eintragen, ohne Haken „Build Variable“.

**4. App deployen.** Im Log steht `2 Migration(en) angewendet.`, danach
`Server laeuft auf …`. Die Tabellen sind jetzt da.

**5. Daten einspielen** (vom eigenen Rechner, im Projektordner):

1. Bei der Datenbank *Make it publicly available* einschalten und einen Port wählen.
2. Importieren. Die URL ist die **öffentliche** aus Coolify:

   ```bash
   DATABASE_URL='postgres://BENUTZER:PASSWORT@SERVER:PORT/postgres' npm run db:import -- ~/Downloads/zir-backup-....json --replace
   ```

3. *Make it publicly available* **sofort wieder ausschalten.**

Die URL nicht in `.env` oder ins Repo schreiben. Achtung bei einem späteren
Import: `--replace` überschreibt auch das, was inzwischen auf dem Server
eingetragen wurde.

Ohne Sicherung stattdessen: erst Schritt 6, dann unter `/admin/sync-episodes` den
RSS-Abgleich starten und im *Terminal* der App:

```bash
node cli.mjs seed db/seed/studio_import_redaktionsplan.sql
```

```bash
node cli.mjs seed db/seed/transkripte_fehlende_folgen.sql
```

**6. Admins anlegen**, im *Terminal* der App, für jede Person (Passwort mindestens
12 Zeichen):

```bash
node cli.mjs admin-password deine@mail.de
```

```bash
node cli.mjs studio-member deine@mail.de Vorname
```

**7. Prüfen:** `/api/episodes` liefert die Folgen, `/login` funktioniert.

## Scripts

| Script | Was es tut |
|---|---|
| `npm run dev` | API + Vite mit Hot Reload |
| `npm run build` | Typecheck (Frontend + Server), Vite-Bundle nach `dist/`, Server-Bundle nach `dist-server/` |
| `npm start` | gebauten Server starten (liefert `dist/` und die API auf Port 3000) |
| `npm run lint` | ESLint, muss ohne Fehler durchlaufen |
| `npm run db:up` | lokales Postgres starten |
| `npm run db:migrate` | Schema auf den neuesten Stand bringen (passiert auch beim Serverstart) |
| `npm run db:import -- <datei> [--replace]` | Backup-Datei einspielen |
| `npm run admin:password -- <email>` | Passwort setzen oder ändern, legt den Admin bei Bedarf an |
| `npm test` | Tests (Vitest); die Studio-API-Tests brauchen `npm run db:up` |
| `npm run db:seed -- <datei.sql>` | Datei aus `db/seed/` einspielen (Redaktionsplan, fehlende Transkripte) |
| `npm run studio:token -- <email> <name>` | Schlüssel für den Studio-Connector (`tools/mcp-studio`) |
| `npm run studio:member -- <email> <Name>` | Anzeigenamen im Studio setzen |

### Umgebungsvariablen

Der Server liest sie zur Laufzeit; keine davon landet im Browser-Bundle.

| Variable | Standard | Wofür |
|---|---|---|
| `DATABASE_URL` | — (Pflicht) | Postgres-Verbindung, z. B. `postgres://zir:zir@localhost:54329/zir` |
| `PORT` | `3000` | Port des Servers (`npm run dev` nutzt 3001 für die API) |
| `RSS_SYNC_SCHEDULE` | an | `off` schaltet den täglichen RSS-Sync ab |
| `DEV_ADMIN` | aus | `1` legt den lokalen Admin `admin@zir.test` an — **nur lokal**, wirkt nur mit lokaler Datenbank |
| `SERVE_STATIC` | an | `0` = nur API, kein Frontend (so läuft die API unter `npm run dev`) |
| `STATIC_DIR` | `dist` | Ordner mit dem Vite-Bundle |
| `MIGRATIONS_DIR` | `db/migrations` | Ordner mit den SQL-Migrationen |
| `OPENROUTER_API_KEY` | — | Studio: KI-Knöpfe über OpenRouter, nur kostenlose Modelle (siehe [KI einrichten](#ki-einrichten)) |
| `RESEND_API_KEY`, `STUDIO_MAIL_FROM`, `STUDIO_SITE_URL` | — | Studio: E-Mail-Hinweise |
| `STUDIO_SOCIAL_WEBHOOK_URL`, `STUDIO_SOCIAL_WEBHOOK_SECRET` | — | Studio: Beiträge gebündelt an n8n o. ä. senden |

In Coolify ist nur `DATABASE_URL` Pflicht; die Studio-Variablen sind optional.

## Architektur

### Routen

| Pfad | Inhalt |
|---|---|
| `/` | Startseite |
| `/episoden` | Episodenliste |
| `/episode/:episodeNumber` | Episodenseite mit Player, Transkript, Links, Schema.org-Daten |
| `/login` | Admin-Login (E-Mail + Passwort) |
| `/admin` | Admin-Bereich (geschützt), startet im Redaktionsplan |
| `/admin/studio/…` | Studio: Redaktionsplan, Folgen-Fahrplan (`folge/:id`), Themen suchen, Archiv, Bericht, Gastauftritte, Einstellungen |
| `/admin/transcriptions` | Transkripte pflegen |
| `/admin/links` | weiterführende Links pro Episode pflegen |
| `/admin/sync-episodes` | RSS-Sync manuell anstoßen |
| `/admin/analytics` | Auswertung des eigenen Trackings |
| `/admin/backup` | alle Datenbank-Inhalte als JSON-Datei herunterladen |

### API

Alles unter `/api`, JSON. Öffentlich:

| Endpunkt | |
|---|---|
| `GET /api/episodes[?search=]` | veröffentlichte Episoden, neueste zuerst |
| `GET /api/episodes/latest` | neueste Episode |
| `GET /api/episodes/:nummer` | Episode mit Transkript und Links |
| `POST /api/analytics/page-view`, `/event` | Tracking (nur nach Cookie-Zustimmung) |
| `POST /api/auth/login`, `/logout`, `GET /api/auth/me` | Anmeldung |

Unter `/api/admin/*` nur mit Admin-Session: Transkripte, Links, RSS-Sync,
Analytics-Auswertung, Backup. Die Endpunkte stehen in `server/api/admin.ts`.
Das Studio liegt unter `/api/admin/studio` (`server/api/studio.ts`), dort gilt
zusätzlich der Studio-Schlüssel des Connectors.

### Woher die Episoden kommen

```
Anchor-RSS-Feed
  → server/rssSync.ts   (täglich 06:00 UTC im Server,
                         oder manuell unter /admin/sync-episodes)
  → Tabelle episodes
  → Frontend und /sitemap.xml
```

### Tabellen

| Tabelle | Zweck |
|---|---|
| `episodes` | Episoden aus dem RSS-Feed; `is_preview` blendet sie aus |
| `episode_transcriptions` | Transkripte, im Admin gepflegt |
| `episode_links` | weiterführende Links, im Admin gepflegt |
| `admin_users` | Admin-Konten mit Passwort-Hash |
| `admin_sessions` | laufende Admin-Logins (nur Hash des Cookie-Tokens) |
| `analytics_sessions`, `analytics_page_views`, `analytics_events` | eigenes Tracking |
| `rss_sync_log` | Protokoll der RSS-Syncs |
| `studio_*` | Studio: Themen, Freigaben, Vorbereitung, Fakten, Clips, Beiträge, Gäste, KI-Protokoll, Einstellungen, Dateien |

### Schema ändern

Die Tabellen stehen in [server/schema.ts](server/schema.ts), alle Abfragen laufen
über Drizzle.

```bash
npm run db:generate
```

erzeugt aus den Änderungen eine neue Datei in `db/migrations/`. Ansehen,
mitcommitten; der Server spielt sie beim nächsten Start ein. Trigger, Funktionen
und Vorlagentexte kennt Drizzle nicht, dafür gibt es eine leere Migration zum
Selbstschreiben:

```bash
npm run db:generate -- --custom --name=mein_trigger
```

Wer lokal noch eine Datenbank aus der Zeit vor Drizzle hat, legt sie einmal neu
an (löscht die lokalen Daten) und füllt sie wie unter
[Datenbank lokal](#datenbank-lokal):

```bash
docker compose down -v
```

`supabase/` ist das alte Backend
und wird nur noch als Referenz aufgehoben, bis `main` umgestellt ist.

### Admin-Zugang

Login mit E-Mail und Passwort. Konten gibt es nur für Admins. Lokal ist
`admin@zir.test` / `zukunft` schon eingerichtet (siehe [Server zum Laufen bringen](#server-zum-laufen-bringen)).

#### Passwort setzen oder ändern

Ein Befehl für beides — existiert die Adresse noch nicht, wird der Admin
angelegt. Das Passwort wird verdeckt abgefragt (zweimal), muss mindestens
12 Zeichen haben und wird nur als scrypt-Hash gespeichert.

| Wo | Befehl |
|---|---|
| lokal mit `npm run dev` | `npm run admin:password -- deine@mail.de` |
| lokal mit Docker | `docker compose exec web node cli.mjs admin-password deine@mail.de` |
| Server (Coolify → App → *Terminal*) | `node cli.mjs admin-password deine@mail.de` |

Danach sind alle laufenden Sitzungen dieses Admins beendet; er muss sich neu
anmelden. Eine Passwort-ändern-Seite im Admin-Bereich gibt es bewusst nicht —
wer das Passwort ändern darf, braucht Zugriff auf Server oder Datenbank.

Nach zehn Fehlversuchen von einer IP ist der Login für 15 Minuten gesperrt.

### Backup

Unter `/admin/backup` lädt ein Admin alle Tabellen als JSON-Datei herunter
(Tabellenliste: `shared/backupTables.ts`). Wiederherstellen:

```bash
npm run db:import -- zir-backup-....json             # in eine leere Datenbank
npm run db:import -- zir-backup-....json --replace   # vorhandene Daten ersetzen
```

Der Import läuft in einer Transaktion und prüft am Ende die Zeilenzahlen —
entweder ist danach alles drin oder nichts geändert. Passwörter stehen nicht im
Backup; bei `--replace` bleiben die vorhandenen erhalten, sonst setzt man sie
mit `admin:password` neu. Auch Backups aus der Supabase-Zeit lassen sich so
einspielen (gleiches Format).

Die Datei enthält personenbezogene Daten: sicher aufbewahren, nie ins Repo
(`zir-backup-*.json` steht in der `.gitignore`).

## Zugänge

Bitte keine Passwörter weitergeben, sondern einladen:

| System | Wofür | Wie |
|---|---|---|
| GitHub | Code | als Collaborator auf dieses Repo |
| Coolify | Deployments, Logs, Datenbank, Container-Terminal | Einladung ins Team |
| Supabase | nur noch das Live-System auf `main`, bis zur Umstellung | über Bolt |

## Weitere Doku

- [ANLEITUNG_REDAKTIONSPLAN.md](ANLEITUNG_REDAKTIONSPLAN.md) und [BEDIENUNG.md](BEDIENUNG.md) — Studio (`/admin/studio`): Einrichtung und Bedienung
- [AGENTS.md](AGENTS.md) — Regeln, Fallstricke, bekannte Baustellen
- [deploy/inbetriebnahme.md](deploy/inbetriebnahme.md) — **Checkliste: alles, was bis zum vollständigen Betrieb eingetragen werden muss**
- [deploy/README.md](deploy/README.md) — Deployment auf Coolify und Umzug von Bolt
- [tools/mcp-studio/README.md](tools/mcp-studio/README.md) — Studio-Connector
