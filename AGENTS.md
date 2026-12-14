# AGENTS.md

Regeln und Fallstricke für alle, die an dieser Website arbeiten — Menschen wie
KI-Assistenten. Cursor und andere Tools lesen diese Datei direkt, Claude Code
über `CLAUDE.md`.

Überblick, Setup und Architektur: [README.md](README.md).
Deployment: [deploy/README.md](deploy/README.md).

## Kurz

- Vite/React-Single-Page-App, Backend komplett Supabase Cloud.
- Produktion ist ein statisches Bundle, das nginx in einem Docker-Container auf Coolify ausliefert.
- Basis-Branch ist derzeit **`vps-deploy`**, nicht `main` (siehe README → Aktueller Stand).

## Regeln

1. **`dist/` nie committen.** Der Container baut es selbst. Bolt hat es früher
   mitcommittet, daraus entstanden bei jedem Merge Konflikte.
2. **`.env` nie committen.** Vorlage ist `.env.example`.
3. **Das Repo ist öffentlich.** Kein Key außer dem anon key, keine Server-IPs,
   keine Mailadressen.
4. **Nie den `service_role`-Key ins Frontend.** Alles mit `VITE_`-Präfix landet
   lesbar im Browser-Bundle. Der Datenzugriff ist über Row Level Security in
   Supabase abgesichert, nicht über den Key.
5. **Datenbank nur über neue Migrationen** in `supabase/migrations/` ändern,
   bestehende Migrationsdateien nicht anfassen.
6. **Neue Tabelle → auch ins Backup.** In `src/lib/backupService.ts` zu
   `BACKUP_TABLES` hinzufügen (Elterntabellen vor abhängigen). Sonst fehlt sie
   im Backup unter `/admin/backup`, ohne dass es jemand merkt. Die Tabelle
   braucht dafür eine RLS-Policy, die Admins lesen lässt.

## Fallstricke

Alle sind schon einmal aufgetreten oder wurden knapp vermieden.

### `VITE_`-Variablen werden beim Build eingebacken

Vite ersetzt `import.meta.env.VITE_*` zur Build-Zeit durch feste Strings. Als
Runtime-Variable im laufenden Container wirken sie nicht — die Seite lädt dann,
wirft aber sofort `Missing Supabase environment variables`.

Eine neue `VITE_`-Variable muss deshalb an vier Stellen ergänzt werden:
`.env.example`, `Dockerfile` (`ARG` und `ENV`), `docker-compose.yaml` (`args`)
und in Coolify mit aktivem Haken **„Build Variable"**.

### Port 3000 an drei Stellen

nginx `listen` in `deploy/nginx/default.conf`, `EXPOSE` und `HEALTHCHECK` im
`Dockerfile`, und *Ports Exposes* in Coolify müssen übereinstimmen. Sonst
findet der Proxy kein Backend und antwortet mit **502 Bad Gateway**. 3000 ist
gewählt, weil Coolify das voreinstellt.

### Neue Routen brauchen keine Server-Config

nginx liefert per `try_files $uri $uri/index.html /index.html` für jede unbekannte URL
die App aus, das Routing passiert im Browser. Folge: Der Server gibt nie einen
echten 404 zurück, auch nicht für Unsinn-URLs.

### nginx: `add_header` in einer `location` verwirft die geerbten Header

Wer in `deploy/nginx/default.conf` eine `location` mit eigenem `add_header`
anlegt, muss dort Security-Header und `X-Robots-Tag` wiederholen. Besonders
wichtig bei `location = /index.html`: Jeder Deep-Link landet per internem
Redirect genau dort.

### Cache-Header nicht vertauschen

`index.html` muss `no-cache` bleiben, `/assets/` darf `immutable` sein. Würde
`index.html` gecacht, zeigt sie nach einem Deploy auf Asset-Hashes, die es
nicht mehr gibt. Und kein `expires` zusätzlich zu `add_header Cache-Control` —
das ergibt zwei Header, und der Browser nimmt den ersten.

### Vorgerenderte Seiten (Prerender)

`scripts/prerender.ts` schreibt nach dem Bundle HTML-Dateien nach `dist/`
(pro Folge, Übersicht, Startseite, `llms.txt`). Im Docker-Build läuft es als
eigener, nicht fataler Schritt, weil `--ignore-scripts` das `postbuild`-Hook
unterdrückt. Lokal läuft es über `postbuild` automatisch mit.

In nginx muss es `try_files $uri $uri/index.html /index.html` bleiben, nicht
`$uri/`: Sonst leitet nginx `/episode/12` per 301 auf `/episode/12/` um, und
zwar auf `http://…:3000`, weil TLS und Port beim Proxy liegen. Die Seiten
werden in `location /` ausgeliefert, deshalb stehen dort `Cache-Control:
no-cache` und die Security-Header.

### Demo-Modus des Redaktionsplans (nur lokal)

Mit `VITE_STUDIO_DEMO=1` in der lokalen `.env` läuft `/admin/studio` unter
`npm run dev` ohne Login, mit Beispieldaten aus
`supabase/seed/studio_import_redaktionsplan.sql`; Änderungen bleiben im
localStorage des Browsers. Die Variable gehört bewusst **nicht** in
Dockerfile, docker-compose oder Coolify: Der Modus hängt zusätzlich an
`import.meta.env.DEV` und fällt im Produktions-Build komplett weg.

### Sitemap

`scripts/generate-sitemap.ts` erzeugt `public/sitemap.xml` beim Build aus der
Tabelle `episodes`. Im Docker-Build ist das bewusst nicht fatal: Ist Supabase
nicht erreichbar, wird die eingecheckte Datei verwendet. Danach läuft
`npm run build --ignore-scripts`, damit `prebuild` sie nicht ein zweites Mal
ohne Fallback erzeugt.

Ein lokales `npm run build` ändert `public/sitemap.xml` (mindestens die
`lastmod`-Daten). Nur committen, wenn tatsächlich neue Episoden dazugekommen sind.

### Kanonische Domain ist `www`

Canonicals, OG-Tags, Sitemap und `robots.txt` zeigen auf
`https://www.zukunft-ist-relativ.de`. nginx leitet die Domain ohne `www` per
301 dorthin um. In Coolify müssen trotzdem **beide** Domains eingetragen sein,
sonst erreicht die Anfrage ohne `www` den Container nie.

### Testdomain ist `noindex`

`zir.torinea.com` bekommt per `map $host` in der nginx-Config
`X-Robots-Tag: noindex, nofollow`. Für eine weitere Staging-Domain reicht eine
Zeile in dieser `map`.

## Vor dem Push prüfen

```bash
npm test                      # automatische Tests
npm run lint                  # muss ohne Fehler durchlaufen
npm run build                 # Typecheck (tsc -b) und Bundle
docker compose up --build     # produktionsnah auf http://localhost:8080
```

Im laufenden Container einen Deep-Link direkt aufrufen (z. B. `/episode/1`,
muss 200 liefern, ohne Umleitung) und `/healthz` (muss `ok` liefern).

## Bekannte Baustellen

- **Zwei Lint-Warnungen offen**, beide harmlos: `exhaustive-deps` in
  `AdminAnalyticsPage.tsx` (funktioniert korrekt, nur das Muster) und
  `only-export-components` in `AuthContext.tsx` (betrifft nur Hot Reload).
  `supabase/functions` ist bewusst nicht gelintet (Deno-Runtime).
- **Großes JS-Bundle.** Alles liegt in einem Chunk mit ~1,2 MB (262 kB gzip).
  Die Admin-Seiten per `React.lazy` nachzuladen wäre der naheliegende erste Schritt.
- **Supabase nicht per CLI verlinkt.** Es gibt kein `supabase/config.toml`;
  Migrationen wurden bisher außerhalb des Repos eingespielt. Wer das Schema
  ändert, muss die Migration selbst im Supabase-Projekt ausführen.
