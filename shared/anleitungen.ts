// Bedienungsanleitungen für Stella und Postiz – eine Quelle für die Aufklapp-Boxen
// („Kurz erklärt“) und die ausführlichen Anleitungsseiten in Admin und Stella.
// Nur Daten, kein JSX: wird von Webseite und Stella gleichermaßen importiert.

export type GuideId = 'stella' | 'postiz';

export interface GuideSection {
  title: string;
  points: string[];
}

export interface Guide {
  id: GuideId;
  name: string;
  /** Ein Satz: wofür ist das Werkzeug da? */
  tagline: string;
  /** „Kurz erklärt“: die Schritte im Alltag, in Reihenfolge */
  quick: string[];
  /** Ausführliche Anleitung */
  sections: GuideSection[];
}

export const GUIDES: Record<GuideId, Guide> = {
  stella: {
    id: 'stella',
    name: 'Stella',
    tagline: 'Stella sammelt die fertigen Beiträge einer Folge. Gepostet wird von Hand, Stella zeigt, was noch offen ist.',
    quick: [
      'Im Studio die Folge öffnen, Schritt „Social Media“, dann „An Stella senden (von Hand posten)“.',
      '„In Stella posten“ öffnet die Liste „Zu posten“ dieser Folge.',
      'Je Beitrag: „Text kopieren“, „Video öffnen“ und herunterladen, dann „<Plattform> öffnen“ und dort posten.',
      'Zurück in Stella „Gepostet“ drücken. Vertan? Gleich danach „Rückgängig“.',
      'Optional: den Link zum fertigen Beitrag über „Link nachtragen“ eintragen.',
    ],
    sections: [
      {
        title: 'Anmelden',
        points: [
          'Stella hat keinen eigenen Login. Wer im Admin-Bereich der Webseite angemeldet ist, kommt über „Stella öffnen“ im Menü direkt hinein.',
          'Ruft man Stella ohne Anmeldung auf, geht es erst zum Admin-Login und danach automatisch zurück zu Stella.',
          '„Abmelden“ in Stella führt zurück in den Admin-Bereich.',
        ],
      },
      {
        title: 'Beiträge aus dem Studio übernehmen',
        points: [
          'Im Studio bei der Folge im Schritt „Social Media“ die Beiträge fertig schreiben (Aufhänger, Text, Hashtags, Clip, Datum).',
          '„An Stella senden (von Hand posten)“ legt alle noch nicht übergebenen Beiträge in Stella an, mit Video-Link. Ein zweiter Klick legt nichts doppelt an.',
          'Danach erscheint der Knopf „In Stella posten“. Er öffnet in Stella genau die Beiträge dieser Folge.',
        ],
      },
      {
        title: 'Posten mit „Zu posten“',
        points: [
          '„Zu posten“ ist die erste Seite im Projekt. Oben steht, was schon fällig ist.',
          '„Text kopieren“ legt Text und Hashtags in die Zwischenablage.',
          '„Video öffnen“ öffnet den Clip zum Herunterladen. Steht dort „kein Video“, hat der Beitrag keinen Clip.',
          '„<Plattform> öffnen“ öffnet Instagram, TikTok usw. Dort den Text einfügen, Video hochladen, posten.',
          'Dann in Stella „Gepostet“: Der Beitrag verschwindet aus der Liste und gilt als veröffentlicht. „Rückgängig“ holt ihn zurück.',
          'Fehlt der Kanal, steht dort „<Plattform>-Kanal anlegen“. Einmal anlegen, danach geht „Gepostet“.',
          'Das Studio übernimmt „Gepostet“ samt Link von selbst, sobald dort Schritt „Social Media“ der Folge geöffnet wird (oder mit „Gepostet-Status holen“).',
        ],
      },
      {
        title: 'Weitere Seiten',
        points: [
          'Board und Kalender: alle Beiträge nach Status bzw. nach Datum.',
          'Assets: Videos und Bilder, die zu den Beiträgen gehören.',
          'Unter „Mehr“: Kampagnen (eine pro Folge), Kanäle, Insights und Projekt-Einstellungen.',
          'Projekt-Einstellungen: dort liegt auch der API-Schlüssel, mit dem das Studio Beiträge an Stella schickt. Nicht weitergeben.',
        ],
      },
      {
        title: 'Bilder und Videos mit KI',
        points: [
          'Am Beitrag unten „Bild oder Video erzeugen“: Stella baut einen Prompt aus Beitrag und Markenprofil. „Prompt kopieren“, im eigenen Werkzeug (z. B. Midjourney, Runway, CapCut) erzeugen.',
          'Ergebnis in Google Drive ablegen, Link bei „Link zum Ergebnis“ einfügen, „Als Medium eintragen“: Es hängt dann am Beitrag.',
          'Eine Bild- oder Video-KI ist nicht direkt angebunden – das ist Absicht, nichts kostet unbemerkt Geld.',
        ],
      },
      {
        title: 'Vorschläge von der KI',
        points: [
          'Kampagnen: unten „Kampagnen vorschlagen (KI)“, optional einen Wunsch eintragen. Vorschläge erst mit „Übernehmen“ anlegen.',
          'Beiträge: in einer Kampagne „Beiträge vorschlagen (KI)“. Sie landen als „Idee“ und erscheinen erst unter „Zu posten“, wenn du sie auf „Entwurf“ setzt.',
          'Geht nur mit OpenRouter-Schlüssel bei Stella. Kosten, Monatsgrenze und Modell stehen unter „Admin“.',
        ],
      },
      {
        title: 'Insights und Admin',
        points: [
          'Insights: Zahlen (Follower, Aufrufe, Likes …) je Kanal aus der App ablesen und eintragen, etwa einmal pro Woche. Stella zeigt den Verlauf und die Veränderung.',
          'Admin: KI-Kosten und Monatsgrenze, Modelle, alle API-Schlüssel und das Protokoll, wer wann was geändert hat.',
          'Claude-Connector „stella“: Damit kann Claude direkt Medien-Links, Varianten und Beiträge eintragen. Einrichtung in stella/mcp/README.md.',
        ],
      },
      {
        title: 'Wenn etwas nicht klappt',
        points: [
          'Knopf „An Stella senden“ fehlt im Studio: Stella ist noch nicht angebunden (Studio → Einstellungen).',
          'Beitrag taucht in „Zu posten“ nicht auf: Er ist schon als gepostet markiert oder noch eine Idee. Im Board nachsehen.',
          'Seite bleibt leer oder zeigt Altes: neu laden (F5).',
        ],
      },
    ],
  },
  postiz: {
    id: 'postiz',
    name: 'Postiz',
    tagline: 'Postiz plant und veröffentlicht die Beiträge automatisch. Das Studio legt sie dort als Entwurf an.',
    quick: [
      'Im Studio die Folge öffnen, Schritt „Social Media“, dann „An Postiz senden (als Entwurf)“.',
      'Im Menü „Postiz öffnen“. Die Beiträge stehen dort als Entwurf am geplanten Tag um 10:00 Uhr.',
      'Entwurf öffnen, Text und Uhrzeit prüfen, fehlendes Video anhängen.',
      'Einplanen: Postiz veröffentlicht dann zur eingestellten Zeit von selbst.',
    ],
    sections: [
      {
        title: 'Anmelden',
        points: [
          'Postiz ist ein eigenes Programm mit eigenem Login. „Postiz öffnen“ im Admin-Menü führt hin.',
          'Steht im Menü „Einrichten …“, ist Postiz noch nicht angebunden (Studio → Einstellungen → Postiz).',
        ],
      },
      {
        title: 'Beiträge aus dem Studio übergeben',
        points: [
          'Im Studio bei der Folge im Schritt „Social Media“ die Beiträge fertig schreiben (Aufhänger, Text, Hashtags, Clip, Datum).',
          '„An Postiz senden (als Entwurf)“ legt jeden noch nicht übergebenen Beitrag als Entwurf im passenden Kanal an. Nichts wird automatisch veröffentlicht.',
          'Am Beitrag steht danach „Als Entwurf an Postiz übergeben am …“. Ein zweiter Klick legt nichts doppelt an. Für einen neuen Versuch gibt es am Beitrag „Erneut senden“; den alten Entwurf in Postiz dann löschen.',
        ],
      },
      {
        title: 'In Postiz einplanen',
        points: [
          'Die Entwürfe stehen im Postiz-Kalender am geplanten Tag um 10:00 Uhr (ohne Datum: morgen).',
          'Entwurf öffnen, Text prüfen, Uhrzeit anpassen, dann einplanen.',
          'Ab dann veröffentlicht Postiz selbst. Das Studio übernimmt „Veröffentlicht“ und den Link von selbst, sobald Schritt „Social Media“ der Folge geöffnet wird (oder mit „Gepostet-Status holen“). Meldet Postiz einen Fehler, steht er am Beitrag.',
        ],
      },
      {
        title: 'Videos',
        points: [
          'Das Studio hängt das Clip-Video automatisch an, wenn der Google-Drive-Link „Jeder mit dem Link“ freigegeben ist (höchstens 100 MB).',
          'Sonst steht am Beitrag „Video bitte in Postiz anhängen“: Video in Postiz von Hand hochladen.',
          'TikTok, Instagram und YouTube brauchen immer ein Video.',
        ],
      },
      {
        title: 'Wenn etwas nicht klappt',
        points: [
          '„In Postiz nicht verbunden“: Der Kanal ist in Postiz noch nicht verbunden. Beitrag wird übersprungen, alle anderen gehen durch.',
          'Welche Kanäle verbunden sind, zeigt Studio → Einstellungen → Postiz.',
          'Ohne Postiz funktioniert das Studio genauso, nur der Knopf fehlt.',
        ],
      },
    ],
  },
};
