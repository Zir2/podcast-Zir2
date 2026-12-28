# Deployment via Docker auf Coolify

Ein Container, ein Node-Prozess: Er liefert das Vite-Bundle aus, beantwortet
`/api` und erzeugt `/sitemap.xml` aus der Datenbank. Die Datenbank ist eine
eigene **PostgreSQL-Ressource in Coolify**.

TLS, Zertifikate und Domain-Routing macht der Coolify-Proxy vor dem Container.
Der Container spricht nur HTTP, auf **Port 3000** — der Wert, den Coolify bei
"Ports Exposes" voreinstellt.

Was früher nginx gemacht hat (Security-Header, www-Redirect, Cache-Header,
SPA-Fallback, `/healthz`, noindex für die Testdomain), steht jetzt in
`server/app.ts`.

Alles, was nach dem Deploy noch eingetragen werden muss (Variablen, Befehle,
Einstellungen, Stella, Postiz, Connectoren), steht als Checkliste in
[inbetriebnahme.md](inbetriebnahme.md).

---

## Setup in Coolify

### 1. Postgres anlegen

Im selben Projekt und auf demselben Server wie die App:
*New Resource* → **PostgreSQL** (Version 17).

- Nach dem Start die **interne** Verbindungs-URL kopieren
  (`postgres://…@<interner-name>:5432/postgres`). Sie funktioniert nur
  innerhalb von Coolify — gut so, die Datenbank braucht keinen öffentlichen Port.
- Unter *Backups* einen täglichen Backup-Plan anlegen (am besten mit S3-Ziel).
  Das ersetzt nicht den JSON-Export unter `/admin/backup`, ist aber die
  schnellere Wiederherstellung.

### 2. App-Ressource

*New Resource* → **Public Repository** (oder GitHub App für Auto-Deploy)

| Feld | Wert |
|---|---|
| Repository | `https://github.com/herbtobias/podcast-website` |
| Branch | `vps-deploy` (nach der Umstellung `main`) |
| Build Pack | **Dockerfile** |
| Dockerfile Location | `/Dockerfile` |
| Ports Exposes | `3000` |

### 3. Environment Variables

| Name | Wert | Build Variable? |
|---|---|---|
| `DATABASE_URL` | interne URL aus Schritt 1 | **nein** — wird zur Laufzeit gelesen |
| `OPENROUTER_API_KEY` | Studio: KI-Knoepfe (optional) | nein |
| `RESEND_API_KEY`, `STUDIO_MAIL_FROM`, `STUDIO_SITE_URL` | Studio: E-Mail-Hinweise (optional) | nein |
| `STUDIO_SOCIAL_WEBHOOK_URL`, `STUDIO_SOCIAL_WEBHOOK_SECRET` | Studio: Social-Media-Beitraege gebuendelt an n8n/Postiz senden (optional) | nein |
| `POSTIZ_URL`, `POSTIZ_API_KEY` (optional `POSTIZ_API_URL`) | Studio: Beitraege als Entwurf an ein selbst gehostetes Postiz uebergeben (optional, Anleitung in [postiz.md](postiz.md)) | nein |
| `STELLA_URL`, `STELLA_API_KEY`, `STELLA_SSO_SECRET` (optional `STELLA_PROJECT_ID`) | Studio: Beitraege an Stella uebergeben, Einmal-Anmeldung (optional, eigener Dienst, Anleitung in [stella.md](stella.md)) | nein |

Kein Volume noetig: Auch die unterschriebenen Einwilligungen von Gaesten
liegen in der Datenbank (Tabelle `studio_files`) und sind damit im
Postgres-Backup aus Schritt 1 enthalten.

Das war's. Die früheren `VITE_SUPABASE_*`-Variablen werden nicht mehr gebraucht
und können raus.

**`DEV_ADMIN` hier nie setzen.** Die Variable legt einen Admin mit dem
öffentlich bekannten Passwort aus der README an. Der Server verweigert das
zwar bei einer nicht-lokalen Datenbank, aber darauf soll man sich nicht verlassen. Optional: `RSS_SYNC_SCHEDULE=off` schaltet den täglichen
RSS-Sync ab (z. B. auf einer zweiten Testinstanz).

### 4. Domains

Ins FQDN-Feld **beide** Domains eintragen:

```
https://www.zukunft-ist-relativ.de,https://zukunft-ist-relativ.de
```

Beide müssen dort stehen, sonst routet der Proxy die nackte Domain gar nicht
erst zum Container — und der Apex→www-Redirect würde nie greifen.

### 5. Healthcheck

| Feld | Wert |
|---|---|
| Path | `/healthz` |
| Port | `3000` |

### 6. Deploy

Beim Start spielt der Server fehlende Migrationen aus `db/migrations/` ein.
Im Log sollte stehen:

```
Migration angewendet: 0001_initial_schema.sql
Server laeuft auf http://localhost:3000
```

Startet Postgres langsamer als die App, wartet der Server bis zu 60 Sekunden
auf die Datenbank.

### 7. Daten und Admin-Login

**Daten einspielen.** Die Backup-Datei muss an die Datenbank, die nur intern
erreichbar ist. Am einfachsten:

1. Bei der Postgres-Ressource *Make it publicly available* einschalten,
   einen Port wählen.
2. Lokal im Repo:
   ```bash
   DATABASE_URL='postgres://…@<server>:<port>/postgres' \
     npm run db:import -- ~/Downloads/zir-backup-....json --replace
   ```
3. *Make it publicly available* **sofort wieder ausschalten.**

**Admin-Passwort setzen** — in Coolify bei der App → *Terminal*:

```bash
node cli.mjs admin-password deine@mail.de
```

Das Passwort wird verdeckt abgefragt und nur als scrypt-Hash gespeichert.

---

## Lokal testen

```bash
docker compose up --build    # Postgres + App, http://localhost:8080
```

Die Datenbank ist dabei dieselbe wie für `npm run dev` (Volume `zir-db`).

| Test | Erwartung |
|---|---|
| `/` | 200 |
| `/episode/12` **direkt aufrufen** | 200, nicht 404 — prüft den SPA-Fallback |
| `/healthz` | `ok` |
| `/api/episodes` | JSON-Liste |
| `/sitemap.xml` | alle Episoden aus der Datenbank |
| `curl -I -H 'Host: zukunft-ist-relativ.de' localhost:8080/` | 301 auf www |
| `curl -I -H 'Host: zir.torinea.com' localhost:8080/` | `X-Robots-Tag: noindex, nofollow` |

---

## Wie der Build funktioniert

`Dockerfile`, zwei Stages:

1. **build** (`node:24-alpine`) — `npm ci`, dann `npm run build`: Typecheck,
   Vite-Bundle nach `dist/`, Server per esbuild in eine Datei
   (`dist-server/index.mjs`, dazu `cli.mjs`)
2. **runtime** (`node:24-alpine`) — nur die beiden Bundles, `dist/` und
   `db/migrations/`; kein `node_modules`, läuft als User `node`

Ergebnis: ~165 MB Image.

---

## Umstellung von Bolt

Erst wenn die Bolt-Subscription ausläuft. Bis dahin schreibt das Live-System
weiter in Supabase — die Daten auf dem VPS sind also nur ein Stand von früher.

1. **Letztes Backup ziehen:** auf www.zukunft-ist-relativ.de unter
   `/admin/backup` (läuft noch gegen Supabase).
2. **Einspielen** wie in Schritt 7, mit `--replace`. Admin-Passwörter auf dem
   VPS bleiben dabei erhalten.
3. **DNS umstellen** (TTL vorab auf 300 s senken):

   | Record | Name | Wert |
   |---|---|---|
   | A | `@` | IP des Coolify-Servers |
   | A | `www` | IP des Coolify-Servers |

   Zusätzlich `AAAA`, falls der Server IPv6 hat. Alte Bolt-/Netlify-Records löschen.
4. **Bolt trennen:** GitHub-Verbindung zu `herbtobias/podcast-website` lösen —
   sonst pusht Bolt weiter auf `main` —, dann Bolt-Hosting deaktivieren.
5. **`vps-deploy` nach `main` mergen** und in Coolify den Branch auf `main` stellen.
6. Aufräumen: `zir.torinea.com` aus `NOINDEX_HOSTS` in `server/app.ts` und aus
   Coolify entfernen, `supabase/` aus dem Repo löschen.

Zwischen Schritt 1 und 3 gehen neue Tracking-Daten der Live-Seite verloren —
das Fenster also kurz halten.
