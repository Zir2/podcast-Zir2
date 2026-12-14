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
   - `supabase/migrations/20261214120000_studio_approvals_id.sql` (id-Spalte für das Backup)

   **Wichtig:** Erst die Migrationen ausführen, dann deployen. Das Backup unter
   `/admin/backup` liest die Studio-Tabellen mit und bricht ab, solange sie fehlen.
   - `supabase/seed/studio_members.example.sql` mit euren echten Login-E-Mails
   - `supabase/seed/studio_import_redaktionsplan.sql` (bisheriger Redaktionsplan, 53 Einträge)
2. **Hosting:** Nichts zu tun. Der Docker-Build auf Coolify ruft `scripts/prerender.ts`
   nach dem Bundle selbst auf und nutzt dafür die vorhandenen Build-Variablen
   `VITE_SUPABASE_URL` und `VITE_SUPABASE_ANON_KEY`. Ist Supabase beim Build nicht
   erreichbar, läuft die Seite wie bisher als reine React-App weiter.
   nginx liefert die vorgerenderten Seiten direkt aus (`try_files $uri $uri/index.html`).

Fehlt Schritt 1, zeigt nur der Redaktionsplan eine Fehlermeldung; der Rest der Seite läuft normal.

## Prüfen

- `npm test` – 15 automatische Tests (Freigabe-Logik, Ansichten, CSV-Export, Prerender,
  Datenbank-Regeln gegen echtes Postgres im Speicher)
- `npm run dev` – lokal starten, dann `http://localhost:5173/admin/studio`
- Ohne Login und ohne Datenbank ansehen: `VITE_STUDIO_DEMO=1` in die lokale `.env`, dann
  `npm run dev` (Demo-Modus mit Beispieldaten, Änderungen nur im Browser)
- `docker compose up --build` – produktionsnah auf `http://localhost:8080`, dann z. B.
  `/episode/1` aufrufen: muss 200 liefern, ohne Umleitung auf `/episode/1/`

## Weitere Änderungen

- Sicherheitsupdates der Pakete (`npm audit` für Produktion: 0 Lücken)
- Suche auf der Webseite: Suchbegriff wird bereinigt, bevor er in den Datenbankfilter geht
- Admin-Navigation zeigt die Links jetzt auch am Handy
