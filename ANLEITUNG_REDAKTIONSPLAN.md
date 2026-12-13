# Content-Plattform: Redaktionsplan und Crawler-Sichtbarkeit

Dieser Branch bringt zwei Dinge:

1. **Redaktionsplan** unter `/admin/studio` (nur für Admins): Planung, Themenideen,
   Archiv, Freigabe zu zweit (Grün/Gelb/Rot), Versionsverlauf, CSV-Export und JSON-Sicherung.
2. **Sichtbarkeit für Suchmaschinen und KI-Crawler**: Nach dem Build werden pro Folge
   fertige HTML-Seiten mit Transkript erzeugt, dazu `llms.txt`; `/admin` und `/login`
   sind in `robots.txt` gesperrt.

Die bestehende Webseite ändert sich für Besucher nicht.

## Nach dem Mergen (einmalig, ca. 5 Minuten)

1. **Datenbank:** Im Supabase-Dashboard unter *SQL Editor → New query* nacheinander ausführen:
   - `supabase/migrations/20261213120000_create_studio_redaktionsplan.sql` (legt die Tabellen an;
     kann gefahrlos mehrfach ausgeführt werden, ändert keine bestehenden Tabellen)
   - `supabase/seed/studio_members.example.sql` mit euren echten Login-E-Mails
   - `supabase/seed/studio_import_redaktionsplan.sql` (bisheriger Redaktionsplan, 53 Einträge)
2. **Hosting:** Damit die Crawler-Seiten entstehen, muss beim Veröffentlichen `npm run build`
   laufen und `VITE_SUPABASE_URL` sowie `VITE_SUPABASE_ANON_KEY` müssen gesetzt sein.
   Wird stattdessen nur der committete Ordner `dist/` ausgeliefert, einmal lokal
   `npm run build` ausführen und `dist/` committen.

Fehlt Schritt 1, zeigt nur der Redaktionsplan eine Fehlermeldung; der Rest der Seite läuft normal.

## Prüfen

- `npm test` – 15 automatische Tests (Freigabe-Logik, Ansichten, CSV-Export, Prerender,
  Datenbank-Regeln gegen echtes Postgres im Speicher)
- `npm run dev` – lokal starten, dann `http://localhost:5173/admin/studio`

## Weitere Änderungen

- Sicherheitsupdates der Pakete (`npm audit` für Produktion: 0 Lücken)
- Suche auf der Webseite: Suchbegriff wird bereinigt, bevor er in den Datenbankfilter geht
- Admin-Navigation zeigt die Links jetzt auch am Handy
