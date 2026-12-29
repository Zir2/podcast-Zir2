# Einrichtung in Coolify, Schritt für Schritt

Wie bei den anderen Projekten: eine Datenbank und ein User in der zentralen
Postgres, die App als eigene Ressource. Passwörter und Hostnamen gehören nur
nach Coolify, nie ins Repo.

## 1. Passwort erzeugen (auf dem eigenen Rechner)

```bash
openssl rand -hex 24
```

Im Passwortmanager speichern.

## 2. Datenbank und User anlegen

Coolify → zentrale Postgres-Ressource → **Terminal**:

```bash
psql -U "$POSTGRES_USER" -d postgres
```

Dann, mit dem Passwort aus Schritt 1:

```sql
CREATE DATABASE zir;
CREATE USER zir_user WITH PASSWORD '<passwort>';
GRANT ALL PRIVILEGES ON DATABASE zir TO zir_user;
REVOKE ALL ON DATABASE zir FROM PUBLIC;
\c zir
GRANT ALL ON SCHEMA public TO zir_user;
\q
```

Die Tabellen legt die App beim ersten Start selbst an.

## 3. App anlegen

*New Resource → Public Repository*, im selben Projekt wie die Postgres:

| Feld | Wert |
|---|---|
| Repository | `https://github.com/herbtobias/podcast-website` |
| Branch | `vps-deploy-studio` |
| Build Pack | Dockerfile (`/Dockerfile`) |
| Ports Exposes | `3000` |
| Domain | `https://zir.torinea.com` |
| Healthcheck | Pfad `/healthz`, Port `3000` |

## 4. Umgebungsvariablen

Ohne Haken bei „Build Variable“:

```
DATABASE_URL=postgres://zir_user:<passwort>@<postgres-host>:5432/zir
```

`<postgres-host>` ist derselbe wie bei den anderen Apps. Optional
`OPENROUTER_API_KEY` (KI im Studio). `DEV_ADMIN` nie setzen.

## 5. Deployen

Im Log steht `2 Migration(en) angewendet.`

## 6. Admin anlegen

Coolify → App → **Terminal**, mit derselben E-Mail-Adresse wie im alten System
(mindestens 12 Zeichen Passwort):

```bash
node cli.mjs admin-password deine@mail.de
```

## 7. Daten einspielen

1. Auf der neuen Seite unter `/login` anmelden.
2. `/admin/backup` → *Wiederherstellen* → Sicherungsdatei wählen.
3. *Vorhandene Daten ersetzen* anhaken → **Einspielen**.
4. Neu anmelden, das Passwort bleibt gleich.

## 8. Backup einschalten

Postgres-Ressource → *Backups*: täglicher Plan, `zir` muss mitgesichert werden.

## Wenn es hakt

| Meldung | Ursache |
|---|---|
| App erreicht die Datenbank nicht | Bei der App *Connect to Predefined Network* einschalten, neu deployen |
| `password authentication failed` | Passwort oder User in `DATABASE_URL` stimmt nicht |
| `permission denied for schema public` | In Schritt 2 fehlt `\c zir` mit dem letzten `GRANT` |
| 502 Bad Gateway | *Ports Exposes* steht nicht auf `3000` |
