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

## Stufe 2: Folgen-Paket und KI (einmalig einrichten)

1. **Migration:** `supabase/migrations/20261214130000_studio_stufe2_ki_paket.sql` im SQL-Editor ausführen
   (legt Einstellungen, Vorlagen, KI-Aufträge, Pakete und Fakten an; mehrfach ausführbar).
2. **OpenRouter:** Schlüssel auf openrouter.ai anlegen, dort ein **Ausgabenlimit am Schlüssel** setzen und in den
   Datenschutz-Einstellungen Anbieter ausschließen, die Eingaben zum Training nutzen.
3. **Secret:** Supabase-Dashboard → Edge Functions → Secrets: `OPENROUTER_API_KEY` eintragen.
   Der Schlüssel gehört nie in `.env`, das Repo oder eine Tabelle.
4. **Funktion deployen:** `supabase functions deploy studio-ai` (oder im Dashboard anlegen und
   `supabase/functions/studio-ai/index.ts` plus `supabase/functions/_shared/studio-ai-core.ts` hochladen).
5. **Modell wählen:** `/admin/studio/einstellungen` → Modell-Kennung von openrouter.ai/models eintragen,
   Monatslimit (Standard 10 USD) und optional Websuche.

Ohne Schritte 2–4 funktioniert der **lokale Modus** trotzdem: Im Folgen-Paket „Prompt kopieren“, in Claude oder
Gemini einfügen, Antwort zurückkopieren. Das kostet nichts extra.

Die Funktion arbeitet mit dem Login des Nutzers, nicht mit dem `service_role`-Schlüssel; Row Level Security gilt
also auch dort. Jede Ausführung landet mit Kosten in `studio_runs`; das Monatslimit summiert diese Kosten.

## Stufe 3: Themenfinder und Archiv (einmalig einrichten)

1. **Migration:** `supabase/migrations/20261214140000_studio_stufe3_themenfinder.sql` (Vorlage „themen“).
2. **Fehlende Transkripte:** `supabase/seed/transkripte_fehlende_folgen.sql` im SQL-Editor ausführen. Legt die
   Transkripte von #9, #10, #14, #19–#23 und #32 an (maschinell erkannt, ohne Sprecher); vorhandene Transkripte
   werden nicht überschrieben. Danach erscheinen sie auch auf der Webseite und in den Crawler-Seiten.

Danach im Redaktionsplan (Bedienung: `BEDIENUNG.md`):
- **Archivsuche** (`/admin/studio/archiv`): Volltextsuche über Titel, Beschreibung und alle Transkripte.
- **Dopplungs-Check:** Im Thema zeigt ein Kasten ähnliche frühere Folgen, während man tippt.
- **Themen suchen** (`/admin/studio/themenfinder`): Erfolgsmuster aus den Abrufen der ersten 7 Tage, Begriffe,
  die oft vorkamen, aber nie eine eigene Folge hatten, und neue Vorschläge per Server oder lokal. Vorschläge
  landen unter „Themenideen“ mit Quelle „KI“ und Begründung in den Notizen; doppelte Titel werden übersprungen.

Die Suche läuft im Browser über die öffentlichen Tabellen `episodes` und `episode_transcriptions`; dafür ist
keine Datenbankänderung nötig.

## Stufe 4: Nach der Aufnahme (einmalig einrichten)

1. **Migration:** `supabase/migrations/20261214150000_studio_stufe4_nach_der_aufnahme.sql`
   (Transkript-Abschnitte, Clips, Shownotes-Felder, Vorlagen „shownotes“ und „clips“).
2. **Lokale Spracherkennung:** siehe `tools/transkription/README.md`. Einzelspuren auf `Transkribieren.cmd`
   ziehen; daneben entstehen `.srt`-Dateien. Die Audiodateien bleiben auf dem PC (entschieden am 14.12.2026).

Ablauf im Studio: Thema öffnen → Schritt **Aufnahme** und **Veröffentlichen** (Bedienung: `BEDIENUNG.md`)
1. **Transkript:** pro Sprecher die SRT hochladen → Vorschau → „Zusammenführen und speichern“. Sprecher lassen
   sich pro Zeile korrigieren. „Auf die Webseite übernehmen“ ersetzt das öffentliche Transkript der Folge.
2. **Shownotes und Kapitel:** 3 Titel (max. 60 Zeichen), Beschreibung 120–180 Wörter, Kapitel ab 00:00, Tags.
3. **Clips und Schnittplan:** 5–8 Clips mit Zeitmarken, Aufhänger, Überschrift, Zitat. Ob das Zitat wörtlich im
   Transkript steht, prüft die Seite selbst. Clips freigeben oder verwerfen; freigegebene bleiben bei neuen
   Läufen unangetastet.

Beides geht über den Server (OpenRouter) oder lokal per Prompt kopieren und Ergebnis einfügen.

## Stufe 5: Social Media, Video-Prompts und Kalender (einmalig einrichten)

1. **Migration:** `supabase/migrations/20261214160000_studio_stufe5_social_media.sql` im SQL-Editor ausführen
   (legt `studio_social_posts` mit RLS `is_admin()` und die Vorlage „social“ an; mehrfach ausführbar).

Ablauf im Studio: Thema öffnen → Schritt **Social Media** (und Übersicht unter `/admin/studio/kalender`)
1. **Video-Prompts & Beiträge:** Ein Klick auf „Video-Prompts & Beiträge mit KI erstellen“ (Server oder lokal per
   Kopieren & Einfügen) erzeugt aus den freigegebenen Clips für jeden Clip einen 9:16-Video-Prompt sowie zeitlich
   gestaffelte Beiträge für YouTube Shorts, Instagram Reels und LinkedIn. Bereits ausgefüllte Video-Prompts sowie
   geplante oder veröffentlichte Beiträge werden bei neuen Läufen nie überschrieben.
2. **Social-Media-Kalender (`/admin/studio/kalender`):** Zeigt alle Beiträge über alle Folgen hinweg nach Termin
   sortiert (inkl. Überfällig-Markierung, Kanal-Filter, 1-Klick-Kopieren und Direkt-Abhaken).
3. **7-Tage-Abrufe:** Eine Woche nach Veröffentlichung die Abrufe der ersten 7 Tage aus Spotify for Creators direkt
   in Schritt 5 eintragen. Die Seite vergleicht den Wert sofort mit dem Median der bisherigen Folgen und speist den
   Themenfinder aus Stufe 3.

## Ergänzungen: Kanäle, Zahlen, Gäste, Hinweise, Sicherung, Connector (einmalig einrichten)

1. **Migration:** `supabase/migrations/20261214170000_studio_ergaenzungen.sql` im SQL-Editor ausführen
   (nach der Migration von Stufe 5; mehrfach ausführbar). Sie
   - erweitert Social Media um TikTok und Facebook, Aufrufe und Link pro Beitrag,
   - legt `studio_stats_daily`, `studio_guests`, `studio_appearances` an (RLS `is_admin()`),
   - legt den privaten Speicher-Bucket `studio-einwilligungen` an (nur Admins, nur über 60-Sekunden-Links).
   Reihenfolge aller Studio-Migrationen: `20261213120000`, `20261214120000`, `20261214130000`, `20261214140000`,
   `20261214150000`, `20261214160000`, `20261214170000`.
2. **Kanäle:** Studio › Einstellungen. Standard: TikTok, Instagram, Facebook. YouTube Shorts und LinkedIn zuschaltbar.
3. **Zahlen (`/admin/studio/bericht`):** In Spotify for Creators die Gesamt-Statistik als CSV exportieren und hochladen.
   Tage mit auffälligen Ausreißern (mindestens 20 und das Vierfache des Üblichen, nicht in der Woche nach einer neuen Folge)
   werden markiert und im Monatsbericht nicht mitgezählt. Abrufe pro Folge nach 7 Tagen weiter von Hand eintragen.
4. **Gäste:** Im Schritt „Thema“ Gäste eintragen. Ohne erteilte Einwilligung sind Clips und Social Media gesperrt.
   Das Formular unter „Formular drucken“ ist ein **Entwurf** und muss vor dem ersten Einsatz rechtlich geprüft und um
   Hosts-Anschrift, Kontakt-Mail und Link zur Datenschutzerklärung ergänzt werden. Bei Widerruf löscht das Studio nichts
   selbst, sondern sperrt und zeigt eine Liste, was von Hand zu entfernen ist.
5. **E-Mail-Hinweise (optional):** Bei resend.com Konto und Absender-Domain einrichten. In Supabase › Edge Functions ›
   Secrets `RESEND_API_KEY`, `STUDIO_MAIL_FROM` (z. B. `Podcast-Studio <studio@eure-domain.de>`) und optional
   `STUDIO_SITE_URL` setzen, dann `supabase functions deploy studio-notify`. In Studio › Einstellungen „E-Mail-Hinweise“
   einschalten. Mail geht an das andere Mitglied bei Gelb/Rot und wenn ein Recherche-Paket fertig ist.
6. **Automatische Sicherung (optional):** siehe [`tools/sicherung/README.md`](tools/sicherung/README.md).
7. **Claude-Connector (optional):** siehe [`tools/mcp-studio/README.md`](tools/mcp-studio/README.md).

## Prüfen

- `npm test` – 83 automatische Tests (Freigabe-Logik, KI-Antworten, Transkripte, Social Media, Zahlen,
  Gäste, Hinweise, Sicherung, Connector, Datenbank-Regeln gegen echtes Postgres im Speicher)
- `npm run dev` – lokal starten, dann `http://localhost:5173/admin/studio`
- `docker compose up --build` – produktionsnah auf `http://localhost:8080`, dann z. B.
  `/episode/1` aufrufen: muss 200 liefern, ohne Umleitung auf `/episode/1/`

## Weitere Änderungen

- Sicherheitsupdates der Pakete (`npm audit` für Produktion: 0 Lücken)
- Suche auf der Webseite: Suchbegriff wird bereinigt, bevor er in den Datenbankfilter geht
- Admin-Navigation zeigt die Links jetzt auch am Handy
