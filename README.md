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
- **Backend:** eigene API in `server/` — Node 24, [Hono](https://hono.dev), [postgres.js](https://github.com/porsager/postgres)
- **Datenbank:** PostgreSQL 17
- **Produktion:** ein Docker-Container auf Coolify; Node liefert Seite und API
  aus, Postgres ist eine eigene Coolify-Ressource

```
Browser ──► Coolify-Proxy (TLS) ──► Container :3000 ──► Postgres
                                     ├─ /api/*        API
                                     ├─ /sitemap.xml  aus der Datenbank
                                     └─ alles andere  Vite-Bundle (dist/)
```

## Lokal starten

Voraussetzung: Node 24, Docker.

```bash
cp .env.example .env     # passt so für die lokale Datenbank
npm ci
npm run db:up            # Postgres im Docker-Container (Port 54329)
npm run db:import -- ~/Downloads/zir-backup-....json    # Daten einspielen
npm run dev              # http://localhost:5173
```

**Lokaler Admin-Login:** `admin@zir.test` / `zukunft` — unter `/login`, ohne
weitere Einrichtung. Das Konto legt der Server beim Start an, sowohl bei
`npm run dev` als auch bei `docker compose up`. Es funktioniert nur mit einer
lokalen Datenbank (Details in `server/devAdmin.ts`) und existiert auf dem
Server nie.

`npm run dev` startet die API (Port 3001) und Vite (Port 5173) zusammen; Vite
leitet `/api` an die API weiter. Das Datenbankschema legt die API beim Start
selbst an.

Ohne Backup-Datei bleibt die Seite leer, bis man unter `/admin/sync-episodes`
einmal den RSS-Sync anstößt. Das Backup kommt von `/admin/backup` auf der
laufenden Seite.

Produktionsnah testen, genau so wie Coolify baut:

```bash
docker compose up --build   # http://localhost:8080 (belegt? WEB_PORT=8081 davor)
```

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
| `npm run dev:stella` | Stella lokal (UI 5174, API 3002, Datenbank `stella`), siehe [stella/README.md](stella/README.md) |
| `npm run build:stella` | Stella bauen (Typecheck, Bundle, Server) |
| `npm run stella:owner -- <email>` / `stella:token -- <name> [projekt-id]` | Stella-Besitzer anlegen / Stella-Schlüssel ausstellen |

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
| `OPENROUTER_API_KEY` | — | Studio: KI-Knöpfe über OpenRouter (Modell wählt man im Studio) |
| `RESEND_API_KEY`, `STUDIO_MAIL_FROM`, `STUDIO_SITE_URL` | — | Studio: E-Mail-Hinweise |
| `STUDIO_SOCIAL_WEBHOOK_URL`, `STUDIO_SOCIAL_WEBHOOK_SECRET` | — | Studio: Beiträge gebündelt an n8n o. ä. senden |
| `POSTIZ_URL`, `POSTIZ_API_KEY` (`POSTIZ_API_URL`) | — | Studio: Beiträge als Entwurf an Postiz, Rückmeldung „gepostet“ ([deploy/postiz.md](deploy/postiz.md)) |
| `STELLA_URL`, `STELLA_API_KEY` (`STELLA_PROJECT_ID`) | — | Studio: Beiträge an Stella, Rückmeldung „gepostet“ ([deploy/stella.md](deploy/stella.md)) |
| `STELLA_SSO_SECRET` | — | Einmal-Anmeldung in Stella über den Admin (gleicher Wert bei Stella) |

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
| `/admin/studio/…` | Studio: Redaktionsplan, Folgen-Fahrplan (`folge/:id`), Themen suchen, Kalender, Archiv, Bericht, Gastauftritte, Einstellungen |
| `/admin/stella` | Weiterleitung nach Stella mit Einmal-Anmeldung |
| `/admin/anleitung/:id` | Anleitungen für Stella und Postiz |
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
| `schema_migrations` | welche Migrationen schon gelaufen sind |
| `studio_*` | Studio: Themen, Freigaben, Vorbereitung, Fakten, Clips, Beiträge, Gäste, KI-Protokoll, Einstellungen, Dateien |

**Stella** ist ein eigener Dienst in `stella/` mit eigener Datenbank `stella`
und eigenen Migrationen (`stella/db/migrations/`); Überblick in
[stella/README.md](stella/README.md).

Die Migrationen liegen in `db/migrations/`. `supabase/` ist das alte Backend
und wird nur noch als Referenz aufgehoben, bis `main` umgestellt ist.

### Admin-Zugang

Login mit E-Mail und Passwort. Konten gibt es nur für Admins. Lokal ist
`admin@zir.test` / `zukunft` schon eingerichtet (siehe [Lokal starten](#lokal-starten)).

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
- [deploy/stella.md](deploy/stella.md), [deploy/postiz.md](deploy/postiz.md) — Stella und Postiz einrichten
- [stella/README.md](stella/README.md), [stella/mcp/README.md](stella/mcp/README.md) — Stella und ihr Claude-Connector
- [tools/mcp-studio/README.md](tools/mcp-studio/README.md) — Studio-Connector
