# Studio (`/admin/studio`)

Internes Modul für Redaktionsplan, Folgen-Fahrplan, KI-Pakete, Shownotes,
Clips, Social Media, Gäste und Zahlen. Nur für Konten in `admin_users`.

- **Daten:** `repo.ts` ruft die Studio-API auf (`server/api/studio.ts`,
  `/api/admin/studio`). Tabellen: `db/migrations/0002_studio.sql`.
- **Rechte** prüft der Server: nur freigegebene Tabellen, Freigabe nur in der
  eigenen Spalte, KI-Protokoll nicht löschbar, Verlauf nur per Trigger.
- **KI:** `ai.ts` legt einen Auftrag in `studio_runs` an. Server-Modus ruft
  `/ai/run` (OpenRouter), lokaler Modus kopiert den Prompt.
- **Einrichtung:** `ANLEITUNG_REDAKTIONSPLAN.md`, Bedienung: `BEDIENUNG.md`.
- **Tests:** `npm test` (Logik ohne Datenbank; `tests/studio-api.test.ts` mit
  der Docker-Datenbank aus `npm run db:up`).
