# Postiz einrichten und mit dem Studio verbinden

Postiz ist ein Open-Source-Planer für Social-Media-Beiträge, den ihr selbst betreibt. Das Studio
übergibt die Beiträge einer Folge als **Entwurf** an Postiz (Schritt 5 → „An Postiz senden“);
eingeplant und veröffentlicht wird in Postiz.

**Postiz ist optional.** Ohne die beiden Variablen unten läuft das Studio vollständig weiter, nur der
Übergabe-Knopf fehlt. Abschalten = Variablen in Coolify löschen und neu deployen.

Stand der Angaben: Postiz-Doku (docs.postiz.com), geprüft am 17.12.2026. Postiz ändert sich schnell –
bei Abweichungen gilt die aktuelle Doku.

---

## 1. Voraussetzungen

- **Arbeitsspeicher:** Postiz bringt eigene Dienste mit (PostgreSQL, Redis, Temporal). Laut Doku
  mindestens 2 vCPU / 2 GB RAM, empfohlen 4 vCPU / 8 GB – zusätzlich zu Webseite und Datenbank.
  Vorher auf dem Server prüfen (`free -h`) und mit Tobias klären, ob Postiz dort mitlaufen darf;
  sonst Server hochstufen oder einen kleinen zweiten Server nur für Postiz nehmen.
- **Eigene Subdomain**, z. B. `postiz.<eure-domain>`. Betrieb unter einem Unterpfad ist nicht dokumentiert.
- Postiz nicht in diesem Repo ablegen – es ist eine eigene Anwendung.

## 2. Postiz auf Coolify installieren

1. In Coolify *New Resource* → nach einer fertigen **Postiz**-Vorlage suchen. Gibt es eine, diese nehmen.
2. Sonst *Docker Compose* mit der offiziellen `docker-compose.yaml` aus
   https://docs.postiz.com/installation/docker-compose (enthält Postgres, Redis und Temporal).
3. Pflicht-Variablen laut Doku (https://docs.postiz.com/self-host/configuration/reference):
   `DATABASE_URL`, `REDIS_URL`, `JWT_SECRET` (langer Zufallswert), `FRONTEND_URL`,
   `NEXT_PUBLIC_BACKEND_URL`, `BACKEND_INTERNAL_URL`. Die URLs zeigen auf eure Postiz-Subdomain.
4. **`API_LIMIT`** (Erstellungen pro Stunde über die API). Die mitgelieferte Compose-Datei setzt 30.
   Eine Folge kann bis zu ~25 Beiträge haben – auf z. B. `100` setzen.
5. Speicher für hochgeladene Videos: Standard ist lokal (`STORAGE_PROVIDER=local`, `UPLOAD_DIRECTORY`).
   In Coolify dafür ein **Volume** anlegen, sonst sind Uploads nach einem Neustart weg.
6. Domain eintragen, deployen, Postiz öffnen und ein Konto anlegen.

## 3. Kanäle verbinden (Entwickler-Apps)

Selbst gehostet braucht Postiz für jede Plattform eine **eigene Entwickler-App** mit Client-ID und
Secret. Die legt ihr mit euren eigenen Konten bei der Plattform an; die Werte kommen als Variablen
in die **Postiz**-Ressource in Coolify (nicht in dieses Repo).

Rückruf-Adresse (Redirect URI) für alle: `<FRONTEND_URL>/integrations/social/<anbieter>`
Genaue Variablennamen und Schritte je Plattform: https://docs.postiz.com/self-host/providers/overview

| Studio-Kanal | Plattform-Portal | Postiz-Variablen (laut Doku) |
|---|---|---|
| TikTok | TikTok for Developers | `TIKTOK_CLIENT_ID`, `TIKTOK_CLIENT_SECRET` |
| Instagram | Meta for Developers (über Facebook-Seite) oder Instagram Standalone | `FACEBOOK_APP_ID`, `FACEBOOK_APP_SECRET` bzw. `INSTAGRAM_APP_ID`, `INSTAGRAM_APP_SECRET` |
| Facebook | Meta for Developers | `FACEBOOK_APP_ID`, `FACEBOOK_APP_SECRET` |
| YouTube Shorts | Google Cloud Console (YouTube Data API) | `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET` |
| LinkedIn | LinkedIn Developers | `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET` |
| X | X Developer Portal | siehe Provider-Seite der Postiz-Doku |

Hinweise:
- Manche Plattformen (v. a. TikTok und Meta) prüfen Apps, bevor sie öffentlich posten dürfen. Das kann
  dauern. Bis dahin zeigt das Studio den Kanal als „in Postiz nicht verbunden“ und überspringt ihn.
- **X kostet:** Die X-API wird pro Beitrag abgerechnet (laut Übersichtsseiten Ende 2026 rund
  0,015 $ pro Beitrag, mit Link rund 0,20 $). Vor dem Einrichten die offizielle Preisseite von X prüfen.
- Für das Studio zählt bei LinkedIn zuerst eine verbundene **LinkedIn-Seite**, sonst das persönliche Profil;
  bei Instagram zuerst „Instagram (Facebook Business)“, sonst „Instagram Standalone“.

## 4. Studio mit Postiz verbinden

1. In Postiz unter den Einstellungen den **API-Schlüssel** (Public API) erzeugen und kopieren.
2. In Coolify bei der **Webseiten**-Ressource (nicht bei Postiz) eintragen, ohne Haken „Build Variable“:

   | Name | Wert |
   |---|---|
   | `POSTIZ_URL` | `https://postiz.<eure-domain>` |
   | `POSTIZ_API_KEY` | der Schlüssel aus Postiz |
   | `POSTIZ_API_URL` | nur nötig, wenn die API nicht unter `POSTIZ_URL/api/public/v1` liegt |

3. Neu deployen. Im Studio unter **Einstellungen → Postiz** muss „Angebunden“ stehen, darunter die
   verbundenen Kanäle. Im Menü erscheint „Postiz öffnen“.

Lokal zum Ausprobieren dieselben Variablen in `.env` eintragen.

## 5. Was beim Übergeben passiert

- Jeder noch nicht übergebene Beitrag wird ein **Entwurf** im passenden Kanal (Text = Aufhänger, Text,
  Hashtags). Nichts wird automatisch veröffentlicht.
- Termin im Entwurf: 10:00 Uhr am geplanten Tag (ohne Datum: morgen). In Postiz anpassen.
- Video: Das Studio lädt das Clip-Video über den Google-Drive-Link und hängt es an – nur wenn Drive die
  Datei direkt herausgibt (Freigabe „Jeder mit dem Link“, höchstens 100 MB). Sonst steht am Beitrag
  „Video bitte in Postiz anhängen“.
- TikTok, Instagram und YouTube verlangen ein Video. Fehlt es und lehnt Postiz den Entwurf deshalb ab,
  meldet das Studio das am Beitrag.
- Erneut senden legt einen weiteren Entwurf an; den alten in Postiz dann löschen.
