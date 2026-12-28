# Automatische Sicherung

Legt regelmäßig eine Sicherung der Datenbank auf eurem eigenen Server ab. Die Datei ist dieselbe wie beim Knopf „Backup“ im Admin-Bereich und lässt sich genauso wieder einspielen.

## Einrichten (einmalig)

1. Einen eigenen Admin-Zugang nur für die Sicherung anlegen: `npm run admin:password -- sicherung@eure-domain.de` (live im Container: `node cli.mjs admin-password <email>`). So müsst ihr nicht euer persönliches Passwort auf dem Server ablegen.
2. `tools/sicherung/.env.example` nach `tools/sicherung/.env` kopieren und ausfüllen.
3. Rechte einschränken: `chmod 600 tools/sicherung/.env`
4. Testlauf: `node tools/sicherung/sicherung.ts` (Node ab 22.18, im Repo-Ordner nach `npm install`)

## Täglich automatisch (Linux, cron)

`crontab -e` und diese Zeile eintragen (Pfad anpassen), läuft jede Nacht um 3:17 Uhr:

```
17 3 * * * cd /pfad/zum/repo && node tools/sicherung/sicherung.ts >> tools/sicherung/sicherung.log 2>&1
```

## Wichtig zur Sicherheit

- **Das Passwort liegt im Klartext in der `.env`.** Deshalb: eigener Zugang nur für die Sicherung, `chmod 600`, und den Server selbst gut schützen. Wird der Server kompromittiert, Passwort sofort ändern (`admin-password`).
- Die Sicherungsdateien enthalten **personenbezogene Daten** (z. B. Gäste mit Kontaktdaten, Analytics). Sie werden nur für den Besitzer lesbar gespeichert (`600`). Nicht in öffentliche Ordner legen und nicht ins Repo.
- Unterschriebene Einwilligungsformulare liegen in der Datenbank (Tabelle `studio_files`), sind aber **nicht** in dieser JSON-Sicherung enthalten. Sie stecken im Postgres-Backup von Coolify.
- Es bleiben die letzten 30 Dateien (`SICHERUNG_BEHALTEN`), ältere werden gelöscht. Gelöscht werden nur Dateien, die nach dem Muster `zir-backup-JJJJ-MM-TT_HH-MM.json` benannt sind.
