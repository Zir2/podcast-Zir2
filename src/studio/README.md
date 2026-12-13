# Studio – Redaktionsplan (Stufe 1)

Internes Modul unter `/admin/studio`. Nur für Konten in `admin_users`.

## Einrichten (einmalig, im Supabase SQL-Editor)

1. Migration ausführen: `supabase/migrations/20261213120000_create_studio_redaktionsplan.sql`
2. Mitglieder anlegen: `supabase/seed/studio_members.example.sql` mit euren echten Login-E-Mails
3. Bisherigen Plan importieren: `supabase/seed/studio_import_redaktionsplan.sql`
   (Stand: Excel-Sicherung; mehrfaches Ausführen legt nichts doppelt an)

## Was es kann

- Themen anlegen, bearbeiten, löschen; Status Vorschlag bis Veröffentlicht
- Freigabe pro Person: Grün, Gelb (Kommentar Pflicht), Rot (Kommentar Pflicht);
  freigegeben erst, wenn alle auf Grün stehen; jede Person kann nur ihre eigene Spalte setzen (RLS)
- Versionsverlauf pro Thema, automatisch per Datenbank-Trigger
- Export als CSV und vollständige Sicherung als JSON

## Tests

`npm test` prüft Freigabe-Logik, Ansichten, Export und die Datenbank-Regeln (PGlite).
