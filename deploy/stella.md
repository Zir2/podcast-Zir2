# Stella auf Coolify einrichten

Stella ist ein **eigener Dienst** mit eigenem Container und eigener Datenbank. Der Code liegt in
diesem Repo unter `stella/` (Überblick: [stella/README.md](../stella/README.md)). Das Studio der
Webseite übergibt Beiträge an Stella, wenn die Stella-Variablen bei der Webseite gesetzt sind.

**Stella ist optional.** Ohne `STELLA_URL`/`STELLA_API_KEY` bei der Webseite läuft das Studio
unverändert, nur der Knopf „An Stella senden“ und der Menüpunkt fehlen.

Platzbedarf: ein Node-Prozess, etwa 150–250 MB RAM, kein Redis und kein Speicher für Dateien
(Medien sind nur Links, z. B. auf Google Drive).

---

## 1. Datenbank

Stella braucht eine **eigene Datenbank**, nicht die der Webseite.

- Einfachster Weg: im Postgres der Webseite eine zweite Datenbank `stella` anlegen
  (Coolify → Postgres-Ressource → Terminal: `createdb -U <user> stella`).
- Oder eine eigene Postgres-Ressource in Coolify.

Die interne Verbindungs-URL (`postgres://…/stella`) braucht Schritt 3. Die Tabellen legt Stella
beim Start selbst an (Migrationen aus `stella/db/migrations`). Schlägt eine Migration fehl, startet
der Container nicht und Coolify behält die alte Version.

**Sicherung:** Stella-Daten liegen nur in dieser Datenbank. Das Postgres-Backup in Coolify muss
die Datenbank `stella` mit einschließen. Die Backup-Seite der Webseite (`/admin/backup`) enthält
Stella **nicht**.

## 2. App-Ressource

*New Resource* → *Public Repository* (bzw. das Repo der Webseite) → Build Pack **Dockerfile**:

| Einstellung | Wert |
|---|---|
| Base Directory | `/` |
| Dockerfile Location | `/stella/Dockerfile` |
| Ports Exposes | `3000` |
| Healthcheck | `/api/health` (antwortet ohne Datenbank) |
| Domain | eigene Subdomain, z. B. `https://stella.<eure-domain>` |

Stella setzt `X-Robots-Tag: noindex` selbst; es landet nicht in Suchmaschinen.

## 3. Umgebungsvariablen (Stella-Ressource)

| Name | Wert | Pflicht? |
|---|---|---|
| `DATABASE_URL` | interne URL der Datenbank `stella` aus Schritt 1 | ja |
| `STELLA_SSO_SECRET` | langer Zufallswert, **derselbe** wie bei der Webseite (Einmal-Anmeldung über den Admin) | empfohlen |
| `STELLA_STUDIO_URL` | Adresse der Webseite, z. B. `https://www.zukunft-ist-relativ.de` | mit SSO ja |
| `OPENROUTER_API_KEY` | für KI-Vorschläge (Kampagnen, Beiträge). Ohne: nur Prompts zum Kopieren | nein |
| `OPENROUTER_MODEL` | Rückfall-Modell, wenn unter Admin keins eingetragen ist, z. B. `openai/gpt-4o-mini` | nein |

Zufallswert erzeugen:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

**`STELLA_DEV_OWNER` hier nie setzen.** Es legt einen Besitzer mit dem öffentlich bekannten
Passwort an (nur für lokal gedacht).

**KI-Kosten:** Die Monatsgrenze steht unter Stella → Admin (Standard 5 USD). Ist sie erreicht,
lehnt Stella weitere Aufträge ab. 0 schaltet KI ab.

## 4. Erster Start und Besitzer

Stella hat genau einen Besitzer, eine Registrierung in der App gibt es nicht. Nach dem ersten
erfolgreichen Deploy einmal im Coolify-Terminal des Stella-Containers:

```sh
node cli.mjs owner <eure-email>
```

Das fragt ein Passwort ab. Mit Einmal-Anmeldung (`STELLA_SSO_SECRET` gesetzt) wird es danach nicht
gebraucht: Wer im Admin der Webseite angemeldet ist, kommt über „Stella öffnen“ hinein und arbeitet
als dieser Besitzer (die E-Mail der Person steht im Protokoll). Fehlt der Besitzer, meldet Stella
„In Stella gibt es noch keinen Besitzer“.

## 5. Mit dem Studio verbinden

1. In Stella ein Projekt anlegen, z. B. „Zukunft ist relativ“ (Typ Marke), und unter
   **Kanäle** die Konten eintragen.
2. **Projekt-Einstellungen → API-Schlüssel** anlegen (gilt nur für dieses Projekt). Der Schlüssel
   wird nur einmal angezeigt.
3. Bei der **Webseite** in Coolify setzen und neu deployen:

| Name | Wert |
|---|---|
| `STELLA_URL` | Adresse von Stella, z. B. `https://stella.<eure-domain>` |
| `STELLA_API_KEY` | Schlüssel aus Schritt 2 |
| `STELLA_PROJECT_ID` | optional bei einem Projektschlüssel; sonst die ID des Projekts (steht in der Adresse: `/p/<id>`) |
| `STELLA_SSO_SECRET` | derselbe Wert wie bei Stella |

4. Prüfen: Studio → Einstellungen zeigt „Stella: angebunden“, Schritt 5 hat „An Stella senden“.

## 6. Claude-Connector (optional)

Der Connector `stella` läuft auf dem eigenen Rechner, nicht auf dem Server. Einrichtung:
[stella/mcp/README.md](../stella/mcp/README.md). Er braucht nur `STELLA_URL` und einen Schlüssel.

## Abschalten

Bei der Webseite `STELLA_URL` und `STELLA_API_KEY` löschen und neu deployen – das Studio zeigt
dann nichts mehr von Stella. Die Stella-Ressource kann danach gestoppt werden; ihre Daten bleiben
in der Datenbank `stella`.
