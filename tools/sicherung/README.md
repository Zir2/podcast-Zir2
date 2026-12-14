# Automatische Sicherung

Legt regelmäßig eine Sicherung der Datenbank auf eurem eigenen Server ab. Die Datei ist dieselbe wie beim Knopf „Backup“ im Admin-Bereich und lässt sich genauso wieder einspielen.

## Einrichten (einmalig)

1. In Supabase einen eigenen Admin-Zugang nur für die Sicherung anlegen (Auth > Users) und in `admin_users` eintragen. So müsst ihr nicht euer persönliches Passwort auf dem Server ablegen.
2. `tools/sicherung/.env.example` nach `tools/sicherung/.env` kopieren und ausfüllen.
3. Rechte einschränken: `chmod 600 tools/sicherung/.env`
4. Testlauf: `npx tsx tools/sicherung/sicherung.ts`

## Täglich automatisch (Linux, cron)

`crontab -e` und diese Zeile eintragen (Pfad anpassen), läuft jede Nacht um 3:17 Uhr:

```
17 3 * * * cd /pfad/zum/repo && npx tsx tools/sicherung/sicherung.ts >> tools/sicherung/sicherung.log 2>&1
```

## Wichtig zur Sicherheit

- **Das Passwort liegt im Klartext in der `.env`.** Deshalb: eigener Zugang nur für die Sicherung, `chmod 600`, und den Server selbst gut schützen. Wird der Server kompromittiert, Passwort sofort in Supabase ändern.
- Die Sicherungsdateien enthalten **personenbezogene Daten** (z. B. Gäste mit Kontaktdaten, Analytics). Sie werden nur für den Besitzer lesbar gespeichert (`600`). Nicht in öffentliche Ordner legen und nicht ins Repo.
- Unterschriebene Einwilligungsformulare liegen im Supabase-Speicher und sind **nicht** in dieser Sicherung enthalten.
- Es bleiben die letzten 30 Dateien (`SICHERUNG_BEHALTEN`), ältere werden gelöscht. Gelöscht werden nur Dateien, die nach dem Muster `zir-backup-JJJJ-MM-TT_HH-MM.json` benannt sind.
