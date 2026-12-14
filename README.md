# Zukunft ist relativ — Website

Website des Podcasts „Zukunft ist relativ": https://www.zukunft-ist-relativ.de

> **Dieses Repo ist öffentlich.** Keine Zugangsdaten, Server-IPs oder internen
> Absprachen committen. Zugänge laufen über Einladungen, siehe [Zugänge](#zugänge).

Regeln und bekannte Fallstricke stehen in [AGENTS.md](AGENTS.md) — bitte vor
der ersten Änderung lesen.

---

## Aktueller Stand (Dezember 2026)

Die Seite zieht von Bolt auf einen eigenen Server um:

| | Branch | Hosting | Domain |
|---|---|---|---|
| **Live** | `main` | Bolt | www.zukunft-ist-relativ.de |
| **Neu** | `vps-deploy` | Docker-Container auf Coolify | zir.torinea.com (Test, `noindex`) |

Umgestellt wird, wenn die Bolt-Subscription ausläuft. Der Ablauf steht in
[deploy/README.md](deploy/README.md#bolt-abschalten).

**Neue Arbeit von `vps-deploy` abzweigen, nicht von `main`.** Nur dort gibt es
das Docker-Setup, und `main` enthält noch die von Bolt mitcommitteten
Build-Artefakte.

---

## Stack

- **Frontend:** Vite 6, React 18, TypeScript, Tailwind CSS 3, React Router 7 (Single-Page-App)
- **Backend:** Supabase Cloud — Postgres, Auth (Google OAuth), eine Edge Function, pg_cron
- **Produktion:** statisches Bundle, ausgeliefert von nginx in einem Docker-Container auf Coolify

Es gibt keinen eigenen Server-Code außer den Edge Functions in `supabase/functions/` (`sync-rss-feed`, `studio-ai`, `studio-notify`).

## Lokal starten

Voraussetzung: Node 22 (wie im Dockerfile), optional Docker.

```bash
cp .env.example .env    # VITE_SUPABASE_ANON_KEY eintragen
npm ci
npm run dev             # http://localhost:5173
```

Den anon key gibt es im Supabase-Dashboard unter *Project Settings → API*. Er ist
öffentlich (steht im Browser-Bundle), gehört aber trotzdem nur in die lokale `.env`.

Produktionsnah testen, genau so wie Coolify baut:

```bash
docker compose up --build   # http://localhost:8080
```

## Scripts

| Script | Was es tut |
|---|---|
| `npm run dev` | Dev-Server mit Hot Reload |
| `npm run build` | Sitemap aus Supabase erzeugen (`prebuild`), dann Typecheck und Bundle nach `dist/`. Braucht die `.env`. |
| `npm run preview` | gebautes `dist/` lokal ausliefern |
| `npm run generate-sitemap` | nur `public/sitemap.xml` neu erzeugen |
| `npm test` | automatische Tests (Vitest): Redaktionsplan-Logik, Prerender, Datenbank-Regeln gegen Postgres im Speicher |
| `npm run lint` | ESLint (Config: `eslint.config.js`), muss ohne Fehler durchlaufen |

## Architektur

### Routen

| Pfad | Inhalt |
|---|---|
| `/` | Startseite |
| `/episoden` | Episodenliste |
| `/episode/:episodeNumber` | Episodenseite mit Player, Transkript, Links, Schema.org-Daten |
| `/login` | Google-Login |
| `/admin` | Admin-Dashboard (geschützt) |
| `/admin/transcriptions` | Transkripte pflegen |
| `/admin/links` | weiterführende Links pro Episode pflegen |
| `/admin/sync-episodes` | RSS-Sync manuell anstoßen |
| `/admin/analytics` | Auswertung des eigenen Trackings |
| `/admin/studio` | Redaktionsplan mit Freigabe zu zweit (Modul in `src/studio/`, siehe [ANLEITUNG_REDAKTIONSPLAN.md](ANLEITUNG_REDAKTIONSPLAN.md)) |
| `/admin/studio/einstellungen` | Modell, Monatslimit, Websuche, Prompt-Vorlagen und Stimmprofil |
| `/admin/studio/archiv` | Volltextsuche über alle Transkripte |
| `/admin/studio/themenfinder` | Themen suchen: Erfolgsmuster, häufige Begriffe, KI-Vorschläge |
| `/admin/studio/kalender` | Folgenübergreifender Social-Media-Kalender (Kanäle in den Einstellungen wählbar) |
| `/admin/studio/bericht` | Spotify-CSV hochladen, Ausreißer markieren, Monatsbericht |
| `/admin/studio/gastauftritte` | Eigene Auftritte in anderen Podcasts |
| `/admin/studio/einwilligung/:id` | Einwilligungsformular für einen Gast zum Drucken (Entwurf) |
| `/admin/studio/folge/:id` | Fahrplan einer Folge in 5 Schritten: Thema, Vorbereitung, Aufnahme, Veröffentlichen, Social Media (alte Adressen `/paket/:id` und `/aufnahme/:id` leiten dorthin um) |
| `/admin/backup` | alle Datenbank-Inhalte als JSON-Datei herunterladen |

### Woher die Episoden kommen

```
Anchor-RSS-Feed
  → Edge Function sync-rss-feed   (täglich 06:00 UTC per pg_cron,
                                   oder manuell unter /admin/sync-episodes)
  → Tabelle episodes
  → Frontend, und beim Build die Sitemap
    und die vorgerenderten Seiten (scripts/prerender.ts)
```

### Vorgerenderte Seiten für Crawler

Nach dem Bundle erzeugt `scripts/prerender.ts` fertige HTML-Seiten mit Titel,
Beschreibung, Transkript und schema.org-Daten: `dist/episode/<nr>/index.html`,
`dist/episoden/index.html`, die Startseite und `dist/llms.txt`. So sehen
Suchmaschinen und KI-Crawler die Inhalte ohne JavaScript; für Besucher ersetzt
React den Inhalt wie bisher.

### Tabellen

| Tabelle | Zweck |
|---|---|
| `episodes` | Episoden aus dem RSS-Feed; `is_preview` blendet sie aus |
| `episode_transcriptions` | Transkripte, im Admin gepflegt |
| `episode_links` | weiterführende Links, im Admin gepflegt |
| `admin_users` | wer Admin-Zugang hat |
| `newsletter_subscriptions` | Newsletter-Anmeldungen |
| `analytics_sessions`, `analytics_page_views`, `analytics_events` | eigenes Tracking |
| `rss_sync_log` | Protokoll der RSS-Syncs |
| `studio_*` | Studio: Themen, Freigaben, Verlauf, Mitglieder, KI-Aufträge, Pakete, Fakten, Transkripte, Clips, Social Media, Tageswerte, Gäste, Gastauftritte |

Die Migrationen liegen in `supabase/migrations/`.

### Admin-Zugang

Login über Google. Freigeschaltet ist, wessen Mailadresse in `admin_users` steht.
Den ersten Admin legt man per SQL an — siehe [SETUP_INSTRUCTIONS.md](SETUP_INSTRUCTIONS.md).

### Backup

Unter `/admin/backup` lädt ein Admin alle Tabellen als JSON-Datei herunter.
Dafür braucht man keine Datenbank-Zugangsdaten: Der Export läuft mit dem
Admin-Login über die normalen RLS-Rechte und lädt große Tabellen seitenweise.

Nicht enthalten sind die Login-Konten (`auth.users` — Admins melden sich nach
einer Wiederherstellung neu mit Google an), das Schema (steht in
`supabase/migrations/`) und `newsletter_subscriptions` (nur für `service_role`
lesbar; die App nutzt die Tabelle nicht, der Newsletter läuft über Brevo).

Die Datei enthält personenbezogene Daten: sicher aufbewahren, nie ins Repo.
Ein Import-Skript für die Wiederherstellung gibt es noch nicht.

## Zugänge

Bitte keine Passwörter weitergeben, sondern einladen:

| System | Wofür | Wie |
|---|---|---|
| GitHub | Code | als Collaborator auf dieses Repo |
| Supabase | Datenbank, Auth, Edge Function, anon key | Einladung in die Organisation |
| Coolify | Deployments, Logs | Einladung ins Team |

## Weitere Doku

- [AGENTS.md](AGENTS.md) — Regeln, Fallstricke, bekannte Baustellen
- [deploy/README.md](deploy/README.md) — Deployment auf Coolify und Umzug von Bolt
- [SETUP_INSTRUCTIONS.md](SETUP_INSTRUCTIONS.md) — Google OAuth und Admin-Einrichtung
- [BEDIENUNG.md](BEDIENUNG.md) — Bedienung des Redaktionsplans für Patrick und Tobias
