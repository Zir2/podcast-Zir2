# AGENTS.md

Regeln und Fallstricke für alle, die an dieser Website arbeiten — Menschen wie
KI-Assistenten. Cursor und andere Tools lesen diese Datei direkt, Claude Code
über `CLAUDE.md`.

Überblick, Setup und Architektur: [README.md](README.md).
Deployment: [deploy/README.md](deploy/README.md).

## Kurz

- Vite/React-Single-Page-App mit eigener API (`server/`, Hono) und Postgres.
- Produktion ist ein Docker-Container auf Coolify: Node liefert Seite und API aus.
- Basis-Branch ist derzeit **`vps-deploy`**, nicht `main` — `main` ist das
  Live-System bei Bolt und spricht noch mit Supabase (siehe README → Aktueller Stand).

## Regeln

1. **`dist/` und `dist-server/` nie committen.** Der Container baut sie selbst.
2. **`.env` nie committen.** Vorlage ist `.env.example`.
3. **Das Repo ist öffentlich.** Keine Keys, keine Passwörter, keine
   Server-IPs, keine Mailadressen. Einzige Ausnahme: das Passwort der lokalen
   Docker-Datenbank (`zir`), die nur an 127.0.0.1 hängt, und der lokale
   Admin `admin@zir.test` / `zukunft`. `DEV_ADMIN=1` deshalb nie in Coolify setzen.
4. **Jeder Zugriff geht über die API.** Das Frontend kennt keine
   Datenbank-Zugangsdaten. Wer was darf, entscheidet die API — es gibt kein
   RLS mehr. Neue Admin-Endpunkte gehören deshalb unter `/api/admin` (dort
   prüft `requireAdmin` die Session); alles unter `/api` außerhalb davon ist
   öffentlich.
5. **Datenbankzugriffe nur über Drizzle**, Tabellen in `server/schema.ts`.
   Schema dort ändern, dann `npm run db:generate` — das legt eine neue Datei in
   `db/migrations/` an, die der Server beim Start einspielt. Bestehende
   Migrationen nicht anfassen. Trigger, Funktionen und Vorlagentexte:
   `npm run db:generate -- --custom`. `supabase/migrations/` ist Altbestand.
6. **Neue Tabelle → auch ins Backup.** In `shared/backupTables.ts` zu
   `BACKUP_TABLES` hinzufügen (Elterntabellen vor abhängigen). Sonst fehlt sie
   im Backup unter `/admin/backup` und beim Import, ohne dass es jemand merkt.
7. **Backup-Dateien nie committen.** Sie enthalten personenbezogene Daten.
8. **Studio (`/admin/studio`) geht nur ueber `/api/admin/studio`** (`server/api/studio.ts`).
   Neue Studio-Tabelle: Schema, Migration, `STUDIO_TABLES` (erlaubte Aktionen) und
   `BACKUP_TABLES` ergaenzen. Der Endpunkt `/db` laesst nur Tabellen aus
   `STUDIO_TABLES` und echte Spaltennamen zu - nie freie SQL-Teile vom Client.
   Dort gilt auch ein Studio-Schluessel (`Authorization: Bearer`, fuer den
   Connector `tools/mcp-studio`); der Rest von `/api/admin` bleibt Session-only.
9. **Studio-Dateien liegen in `studio_files` (bytea), nicht im Dateisystem.**
   Der Container hat kein Volume; alles, was einen Deploy ueberleben muss,
   gehoert in die Datenbank. `studio_files` ist bewusst nicht in `BACKUP_TABLES`
   (Groesse, unterschriebene Formulare) - gesichert wird sie mit dem Postgres-Backup.

10. **Seiten unter `/admin` nur aus `src/studio/ui/` bauen.** Farben über die
    `studio-*`-Variablen, Rückmeldungen über `toast()`, Rückfragen über
    `confirmDialog()` statt `window.confirm`. Werte und Bausteine:
    [src/studio/ui/DESIGN.md](src/studio/ui/DESIGN.md).

## Fallstricke

Alle sind schon einmal aufgetreten oder wurden knapp vermieden.

### Server-Code läuft ohne Build — nur Typen sind erlaubt

`npm run dev` startet `server/index.ts` direkt mit Node (Type Stripping). Node
entfernt dabei nur Typen und übersetzt keine TypeScript-Syntax. Deshalb in
`server/` und `shared/`:

- Imports **mit** Endung: `import { x } from './db.ts'`, Typen per `import type`
- keine `enum`, keine `namespace`, keine Parameter-Properties
  (`constructor(private x: number)`)

`tsc -p tsconfig.server.json` (Teil von `npm run build`) prüft das.

### Drizzle

- `jsonb`-Spalten bekommen das Objekt, nicht `JSON.stringify(wert)` — sonst
  steht ein JSON-**String** in der Datenbank und `event_data->>'x'` liefert nichts.
- Die Eigenschaften in `server/schema.ts` heißen wie die Spalten (snake_case),
  so kennen Frontend und Backup sie. Nicht auf camelCase umstellen.
- In `sql`-Ausdrücken innerhalb der Feldliste eines `select` lässt Drizzle bei
  nur einer Tabelle den Tabellennamen weg. Korrelierte Unterabfragen dort mit
  ausgeschriebenen Namen formulieren.
- `db.execute(sql\`…\`)` liefert Zeitstempel im Postgres-Format. Nur die
  Abfragen über das Schema liefern ISO 8601.
- Fehlermeldungen von Drizzle enthalten SQL **und Werte**. Vor dem Loggen mit
  `dbError()` aus `server/db.ts` auspacken.

### Schreibzugriffe brauchen gleiche Herkunft

Die API lehnt `POST`/`PUT`/`PATCH`/`DELETE` ab, wenn der `Origin`-Header nicht
zum `Host` passt (CSRF-Schutz), und verlangt `Content-Type: application/json`.
Folge: Ein Proxy davor muss den `Host` unverändert durchreichen. Der
Coolify-Proxy tut das; im Vite-Dev-Server steht dafür `changeOrigin: false` in
`vite.config.ts` — die Kurzschreibweise `'/api': url` setzt `changeOrigin: true`
und alle Schreibzugriffe bekommen 403.

### Port 3000 an drei Stellen

`PORT` bzw. `EXPOSE` und `HEALTHCHECK` im `Dockerfile` und *Ports Exposes* in
Coolify müssen übereinstimmen. Sonst findet der Proxy kein Backend und
antwortet mit **502 Bad Gateway**. 3000 ist gewählt, weil Coolify das voreinstellt.

### Neue Seiten auch in `server/pageMeta.ts` eintragen

Der Server setzt für jede Seitenadresse Titel, Beschreibung und Vorschaubild in
die `index.html` ein (Block `<!--seo-->`), weil Link-Vorschauen kein JavaScript
ausführen. Was `pageMeta()` nicht kennt, bekommt Status 404. Neue Route in
`src/App.tsx` → dort ergänzen. Texte für beide Seiten stehen in `shared/seo.ts`.
Auf der Oberfläche heißt es durchgängig „Folge“, nicht „Episode“ (Code und
Adressen wie `/episoden` bleiben).

### Cache-Header nicht vertauschen

`index.html` muss `no-cache` bleiben, `/assets/` darf `immutable` sein. Würde
`index.html` gecacht, zeigt sie nach einem Deploy auf Asset-Hashes, die es
nicht mehr gibt. API-Antworten sind `no-store`. Alles in `server/app.ts`.

### `VITE_`-Variablen werden beim Build eingebacken

Derzeit gibt es keine. Wer eine neue braucht: Vite ersetzt
`import.meta.env.VITE_*` zur Build-Zeit durch feste Strings, als
Runtime-Variable im Container wirken sie nicht. Sie muss dann in
`.env.example`, im `Dockerfile` (`ARG` + `ENV` in der Build-Stage),
`docker-compose.yaml` (`build.args`) und in Coolify mit Haken
**„Build Variable"** stehen. Und: Sie ist im Browser lesbar, also nie ein Geheimnis.

### Keine Schriften oder Skripte von fremden Servern

Schriften kommen per `@fontsource-variable/*` aus dem Bundle (Import in
`src/main.tsx`), nicht von Google Fonts. Jede Ressource von einem fremden
Server schickt die IP-Adresse des Besuchers dorthin und muss in den
Datenschutztext. Neue Schrift: `npm install @fontsource-variable/<name>`,
importieren, Familienname `'<Name> Variable'` verwenden.

### Sitemap

`/sitemap.xml` erzeugt der Server bei jedem Abruf aus der Tabelle `episodes`.
Neue Episoden stehen damit sofort drin. `public/sitemap.xml` ist nur noch der
Fallback, falls die Datenbank nicht antwortet — nicht pflegen.

### Kanonische Domain ist `www`

Canonicals, OG-Tags, Sitemap und `robots.txt` zeigen auf
`https://www.zukunft-ist-relativ.de`. Der Server leitet die Domain ohne `www`
per 301 dorthin um. In Coolify müssen trotzdem **beide** Domains eingetragen
sein, sonst erreicht die Anfrage ohne `www` den Container nie.

### Testdomain ist `noindex`

`zir.torinea.com` steht in `NOINDEX_HOSTS` in `server/app.ts` und bekommt
`X-Robots-Tag: noindex, nofollow`. Für eine weitere Staging-Domain dort ergänzen.

## Vor dem Push prüfen

```bash
npm run lint                  # muss ohne Fehler durchlaufen
npm run build                 # Typecheck Frontend + Server, beide Bundles
docker compose up --build     # produktionsnah auf http://localhost:8080
```

Im laufenden Container einen Deep-Link direkt aufrufen (z. B. `/episode/1`,
muss 200 liefern), `/healthz` (muss `ok` liefern) und `/api/episodes`.

## Bekannte Baustellen

- **Tests nur für Studio und Hilfsfunktionen.** `npm test` (Vitest); die
  Studio-API-Tests laufen gegen die Docker-Datenbank (`npm run db:up`). Die übrige API (Episoden, Links, Analytics) hat noch keine eigenen Tests.
- **Zwei Lint-Warnungen offen**, beide harmlos: `exhaustive-deps` in
  `AdminAnalyticsPage.tsx` (funktioniert korrekt, nur das Muster) und
  `only-export-components` in `AuthContext.tsx` (betrifft nur Hot Reload).
- **JS-Bundle:** Haupt-Chunk ~270 kB (85 kB gzip); Admin, Login und Studio werden
  per `React.lazy` nachgeladen. Icons nie per `import * as Icons from 'lucide-react'`
  holen – das zog früher die ganze Bibliothek (>1 MB) ins Bundle. Für Icons aus
  Daten gibt es `src/lib/contentIcons.ts`.
- **Datenschutztext im Impressum** (`src/components/Impressum.tsx`) beschreibt
  das eigene Tracking und die Cookies. Wer Tracking, Cookies oder externe
  Dienste ändert, muss ihn mitpflegen. Von fremden Servern kommen derzeit nur
  Audio der Folgen (Spotify for Creators, `anchor.fm` / CloudFront); das steht im
  Text. Cover holt der Server, verkleinert sie und liefert sie selbst aus
  (`/api/cover/:folge`, `server/covers.ts`, Zwischenspeicher im Arbeitsspeicher).
- **Newsletter-Formular** (`src/components/Newsletter.tsx`, Brevo) ist auf
  keiner Seite eingebunden. Wer es wieder einbaut, lädt Skript und Styles von
  `sibforms.com` und muss Brevo in den Datenschutztext aufnehmen.
- **`supabase/`** ist Altbestand und wird nach der Umstellung gelöscht.
