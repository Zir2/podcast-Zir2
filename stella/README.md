# Stella

Eigener Dienst zum Planen, Sammeln und Protokollieren von Social-Media-Beiträgen
(Grundlage: `Stella Spec.md` außerhalb des Repos, Abweichungen in `specs/studio-stella/` – lokal).
Stella **veröffentlicht nicht selbst**: gepostet wird von Hand, Stella hält fest, wann und wo.

Gleiche Technik wie die Webseite (Vite + React + Tailwind, Hono, postgres.js), gleiche
`node_modules`, aber **eigener Container, eigene Datenbank, eigene Migrationen**.

## Lokal starten

```bash
npm run db:up        # Postgres der Webseite (Docker), Stella nutzt darin die Datenbank "stella"
npm run dev:stella   # API auf 3002, Oberfläche auf http://localhost:5174
```

Lokaler Login: `admin@zir.test` / `zukunft` (nur mit `STELLA_DEV_OWNER=1` und lokaler Datenbank,
setzt `scripts/dev-stella.mjs`). Die Datenbank `stella` wird beim ersten Start angelegt.

**Einmal-Anmeldung (Standard im Betrieb):** Mit `STELLA_SSO_SECRET` (bei Stella und der Webseite gleich)
und `STELLA_STUDIO_URL` hat Stella keinen eigenen Login. Wer nicht angemeldet ist, landet unter
`<Webseite>/admin/stella`; die Webseite stellt für die angemeldete Person einen Schein aus (HMAC,
60 Sekunden, einmal nutzbar, `shared/stellaSso.ts`), Stella legt damit eine Sitzung für 12 Stunden an
(als Besitzer, die E-Mail steht im Audit). Der Passwort-Login ist dann abgeschaltet.

## Befehle

| Befehl | Wirkung |
|---|---|
| `npm run build:stella` | Typecheck, Oberfläche nach `stella/dist/`, Server nach `stella/dist-server/` |
| `npm run start:stella` | gebauten Server starten (liest `stella/.env`) |
| `npm run stella:migrate` | Migrationen aus `stella/db/migrations/` einspielen |
| `npm run stella:owner -- <email>` | Besitzer anlegen bzw. Passwort setzen (keine Registrierung in der App) |
| `npm run stella:token -- <name> [projekt-id]` | API-Schlüssel ausstellen (mit Projekt-ID nur für dieses Projekt); wird nur einmal angezeigt |

Im Container: `node cli.mjs owner <email>`.

## Aufbau

```
stella/
├── server/     Hono-API: app.ts, auth.ts, migrate.ts, cli.ts, api/*.ts
├── src/        Oberfläche (nav.ts = eine Quelle für Seitenleiste und Tabs)
├── shared/     Typen für Server und Oberfläche (nur Typen, Type Stripping)
├── db/migrations/
└── Dockerfile  Build-Kontext = Repo-Wurzel
```

Es gelten dieselben Regeln wie für die Webseite (`AGENTS.md`): öffentliches Repo, keine
Schlüssel/Adressen, Datenbank nur über neue Migrationen, Server-Code nur mit Typ-Syntax.

## Stand

- Etappe 1 (Gerüst): Login, Besitzer per CLI, Projekte (Typ unveränderlich), Navigation,
  Hell/Dunkel/System, Health, Container.
- Etappe 2 (Planung): Persona/Marke, Kanäle mit Farben, Kampagnen, Beiträge, Board, Kalender.
- Etappe 3 (Mediathek + Posting-Log): Medien **nur als Link** (z. B. Google Drive) mit Varianten
  (Konzept × Länge × Sprache je Kampagne, erneutes Eintragen ersetzt), Caption je Medium, Medien am
  Beitrag (Caption als Kopie), „Posten von Hand“ (Text kopieren, Medium öffnen, Plattform öffnen,
  „Als gepostet eintragen“) und Posting-Log („Schon gepostet“, je Kanal einmal). Kalender-Markierungen
  ✓ kommen nur aus dem Posting-Log.
- Etappe 4 (Schlüssel + Studio-Übergabe): API-Schlüssel (`Authorization: Bearer stella_…`, nur als
  sha256 gespeichert, Klartext einmal). Projektschlüssel sehen nur ihr Projekt und nur Medien,
  Kampagnen, Captions, Beiträge und Posting-Log (Kanäle nur lesen), sonst 403. Anlegen unter
  Projekt-Einstellungen oder per CLI. Das Studio der Webseite übergibt mit `STELLA_URL` +
  `STELLA_API_KEY` je Folge eine Kampagne (`external_ref` `zir-topic:<id>`), je Beitrag einen Beitrag
  (`zir-post:<id>`) und je Clip mit Video-Link ein Medium (Variante, wenn die Clip-Zeiten bekannt sind).
  Erneutes Senden aktualisiert statt zu verdoppeln.
- Einmal-Anmeldung über den Admin der Webseite (siehe oben).
- Klick-Straffung: Seite **„Zu posten“** (`/p/:id/zu-posten`, vorn in der Tab-Leiste) mit allen offenen
  Beiträgen, Überfälliges zuerst; je Beitrag Text kopieren, Video öffnen, Plattform öffnen und „Gepostet“
  (trägt jetzt auf dem geplanten Kanal ein, mit Rückgängig). Filter `?kampagne=<id>` oder `?ref=<external_ref>`;
  das Studio verlinkt mit „In Stella posten“ direkt auf seine Folge. API `GET /projects/:id/todo`.

- Etappe 5 (KI, Insights, Admin): Am Beitrag „Bild oder Video erzeugen“ – Prompt aus Beitrag und
  Markenprofil zum Kopieren; das Ergebnis kommt als Link zurück und hängt dann als Medium am Beitrag
  (keine Bild-/Video-KI angebunden). Mit `OPENROUTER_API_KEY`: „Kampagnen vorschlagen“ und „Beiträge
  vorschlagen“ (landen als Idee) als Hintergrund-Auftrag, Modell aus Projekt › Admin › `OPENROUTER_MODEL`,
  Monatsgrenze (Standard 5 USD), jede Anfrage mit Kosten protokolliert. Insights: Zahlen je Kanal und
  Tag von Hand eintragen, Verlauf mit Veränderung. Admin (`/admin`): KI-Kosten und Grenze, Modell-Profile,
  alle Schlüssel, Protokoll. Projektschlüssel kommen an KI, Insights und Admin nicht heran.
- Etappe 6 (Claude-Connector): `stella/mcp` – lokaler MCP-Server mit 16 Werkzeugen `stella_…`
  (Medien/Varianten als Links, Captions, Beiträge, Posting-Log, Kampagnen). Einrichtung:
  [mcp/README.md](mcp/README.md). Betrieb auf Coolify: [../deploy/stella.md](../deploy/stella.md).
