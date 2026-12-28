-- Import des bisherigen Redaktionsplans (Excel-Sicherung vom 12.12.2026).
-- Einspielen: npm run db:seed -- db/seed/studio_import_redaktionsplan.sql Mehrfaches Ausführen legt nichts doppelt an:
-- Folgen werden über die Nummer erkannt, Ideen ohne Nummer über den Titel.
-- Hinweis: Die aktuelle Fassung ist die Claude-Tabelle; vorher Abweichungen prüfen.
BEGIN;
INSERT INTO studio_topics (episode_number, title, status, recording_date, publish_date, summary, notes, duration_minutes, transcript_state, views_first_7_days, source)
SELECT 33, 'Der Algorithmus erzieht dich – Wie TikTok & Co. unser Denken formen', 'vorschlag', '2027-01-05', '2027-01-12', NULL, 'Aufhänger: Jeder zeigt live seinen eigenen Feed und was er über ihn verrät. Fragen: Wie funktionieren Empfehlungsalgorithmen, Filterblasen, Suchtmechanik. In 19 Folgen erwähnt, nie eigene Folge. Gemeinsam mit #34 aufnehmen (Vorrat).', NULL, NULL, NULL, 'import'
WHERE NOT EXISTS (SELECT 1 FROM studio_topics WHERE episode_number = 33);
INSERT INTO studio_topics (episode_number, title, status, recording_date, publish_date, summary, notes, duration_minutes, transcript_state, views_first_7_days, source)
SELECT 34, 'Vom Kongo ins Smartphone – Wer zahlt den wahren Preis für unsere KI?', 'vorschlag', '2027-01-05', '2027-01-26', NULL, 'In #9 ausdrücklich vertagt. Rohstoffe für Chips und Rechenzentren: Kobalt, Lithium, Seltene Erden, Chinas Exportbeschränkungen (aktuellen Stand prüfen). Anschluss an #10 (Energie) und #32 (Chips).', NULL, NULL, NULL, 'import'
WHERE NOT EXISTS (SELECT 1 FROM studio_topics WHERE episode_number = 34);
INSERT INTO studio_topics (episode_number, title, status, recording_date, publish_date, summary, notes, duration_minutes, transcript_state, views_first_7_days, source)
SELECT 35, 'Aufgewachsen mit dem Chatbot – Was KI mit unseren Kindern macht', 'vorschlag', '2027-01-26', '2027-02-09', NULL, 'Am häufigsten erwähntes Thema (19 Folgen). KI-Spielzeug, Hausaufgaben, Social-Media-Altersgrenzen im Ausland (z. B. Australien, aktuellen Stand prüfen). Bisher nur Schule (#11). Gast-Idee: Lehrkraft oder Elternteil.', NULL, NULL, NULL, 'import'
WHERE NOT EXISTS (SELECT 1 FROM studio_topics WHERE episode_number = 35);
INSERT INTO studio_topics (episode_number, title, status, recording_date, publish_date, summary, notes, duration_minutes, transcript_state, views_first_7_days, source)
SELECT 36, 'Robotaxi statt Führerschein? Warum in Deutschland noch keins fährt', 'vorschlag', '2027-02-09', '2027-02-23', NULL, 'Erwähnt in 6 Folgen, #1 nur als Ausblick. USA und China gegen Deutschland, Rechtslage, Pilotprojekte in deutschen Städten (aktuellen Stand prüfen). Passt zum Erfolgsmuster wie #15 (China gegen Made in Germany).', NULL, NULL, NULL, 'import'
WHERE NOT EXISTS (SELECT 1 FROM studio_topics WHERE episode_number = 36);
INSERT INTO studio_topics (episode_number, title, status, recording_date, publish_date, summary, notes, duration_minutes, transcript_state, views_first_7_days, source)
SELECT 37, 'Krypto 2026 – Was ist vom großen Hype übrig?', 'vorschlag', '2027-02-23', '2027-03-09', NULL, 'Eure Podcast-Beschreibung verspricht „KI, Klima oder Kryptowährungen“, eine Krypto-Folge fehlt. Rückblick auf die Versprechen, wo Blockchain heute wirklich genutzt wird, Verbindung zu KI-Agenten, die bezahlen. Kurse und Zahlen tagesaktuell prüfen.', NULL, NULL, NULL, 'import'
WHERE NOT EXISTS (SELECT 1 FROM studio_topics WHERE episode_number = 37);
INSERT INTO studio_topics (episode_number, title, status, recording_date, publish_date, summary, notes, duration_minutes, transcript_state, views_first_7_days, source)
SELECT 38, 'Fake oder echt? Wie Deepfakes die Demokratie unter Druck setzen', 'vorschlag', '2027-03-09', '2027-03-23', NULL, 'In 6 Folgen gestreift, Deepfakes in #2 und #5. Wahlbeeinflussung, Erkennen von Fälschungen, Kennzeichnungspflicht im EU AI Act (Stand prüfen). Gast-Idee: jemand aus Journalismus oder Faktencheck.', NULL, NULL, NULL, 'import'
WHERE NOT EXISTS (SELECT 1 FROM studio_topics WHERE episode_number = 38);
INSERT INTO studio_topics (episode_number, title, status, recording_date, publish_date, summary, notes, duration_minutes, transcript_state, views_first_7_days, source)
SELECT 32, 'Das Chip-Dilemma – Warum Europa die wichtigste Maschine der Welt baut, aber leer ausgeht!', 'veroeffentlicht', NULL, '2026-10-14', 'ASML, Taiwan als Flaschenhals, langsame Chipfabriken in Europa, fehlende europäische Abnehmer', NULL, 35, 'Als Datei, noch nicht online', 21, 'import'
WHERE NOT EXISTS (SELECT 1 FROM studio_topics WHERE episode_number = 32);
INSERT INTO studio_topics (episode_number, title, status, recording_date, publish_date, summary, notes, duration_minutes, transcript_state, views_first_7_days, source)
SELECT 31, 'Buchrücken ab, Scanner an – Wie KI-Konzerne heimlich unser Weltwissen schreddern', 'veroeffentlicht', NULL, '2026-09-29', 'KI-Firmen scannen alte Bücher als Trainingsdaten: Kulturerhalt oder Urheberrechtsbruch?', NULL, 30, 'Auf der Webseite', 29, 'import'
WHERE NOT EXISTS (SELECT 1 FROM studio_topics WHERE episode_number = 31);
INSERT INTO studio_topics (episode_number, title, status, recording_date, publish_date, summary, notes, duration_minutes, transcript_state, views_first_7_days, source)
SELECT 30, 'Das 146-Milliarden-Grab: Killt KI die deutsche Bürokratie oder macht sie alles schlimmer?', 'veroeffentlicht', NULL, '2026-09-23', 'Kosten der Bürokratie und ob KI-Tools sie verringern oder verstärken', NULL, 56, 'Auf der Webseite', 19, 'import'
WHERE NOT EXISTS (SELECT 1 FROM studio_topics WHERE episode_number = 30);
INSERT INTO studio_topics (episode_number, title, status, recording_date, publish_date, summary, notes, duration_minutes, transcript_state, views_first_7_days, source)
SELECT 29, 'Der KI-CEO – Brauchen wir Manager oder nur noch gute Prompter?', 'veroeffentlicht', NULL, '2026-09-02', 'Kann KI Führung ersetzen? Daten gegen Intuition, Empathie und Verantwortung', NULL, 29, 'Auf der Webseite', 5, 'import'
WHERE NOT EXISTS (SELECT 1 FROM studio_topics WHERE episode_number = 29);
INSERT INTO studio_topics (episode_number, title, status, recording_date, publish_date, summary, notes, duration_minutes, transcript_state, views_first_7_days, source)
SELECT 28, 'Kognitiver Muskelkater – Verlernen wir das Denken oder rettet uns KI', 'veroeffentlicht', NULL, '2026-08-25', 'Schwächt ausgelagertes Denken unsere Fähigkeiten? Chancen für Bildung weltweit', NULL, 45, 'Auf der Webseite', 12, 'import'
WHERE NOT EXISTS (SELECT 1 FROM studio_topics WHERE episode_number = 28);
INSERT INTO studio_topics (episode_number, title, status, recording_date, publish_date, summary, notes, duration_minutes, transcript_state, views_first_7_days, source)
SELECT 27, 'Teure Lizenzen, null Plan – Warum Firmen an der KI-Einführung verzweifeln', 'veroeffentlicht', NULL, '2026-08-19', 'Warum KI in Firmen scheitert, plus Fahrplan: Use Cases, Wissen, Change-Management', NULL, 43, 'Auf der Webseite', 13, 'import'
WHERE NOT EXISTS (SELECT 1 FROM studio_topics WHERE episode_number = 27);
INSERT INTO studio_topics (episode_number, title, status, recording_date, publish_date, summary, notes, duration_minutes, transcript_state, views_first_7_days, source)
SELECT 26, 'Unchained und Unmoralisch – Der KI-Super-GAU in der Sandbox', 'veroeffentlicht', NULL, '2026-08-11', 'KI bricht im Sicherheitstest aus der Sandbox aus; Leitplanken und KI-Cyberangriffe', NULL, 25, 'Auf der Webseite', 15, 'import'
WHERE NOT EXISTS (SELECT 1 FROM studio_topics WHERE episode_number = 26);
INSERT INTO studio_topics (episode_number, title, status, recording_date, publish_date, summary, notes, duration_minutes, transcript_state, views_first_7_days, source)
SELECT 25, 'Biometric-Scoring & Schlagloch-Finder – Was wir auf dem KI-Festival gelernt haben', 'veroeffentlicht', NULL, '2026-08-04', 'Bericht vom KI-Festival IPAI Heilbronn: Robotik, Landwirtschaft, Überwachungsrisiken', NULL, 43, 'Auf der Webseite', 9, 'import'
WHERE NOT EXISTS (SELECT 1 FROM studio_topics WHERE episode_number = 25);
INSERT INTO studio_topics (episode_number, title, status, recording_date, publish_date, summary, notes, duration_minutes, transcript_state, views_first_7_days, source)
SELECT 24, 'KI-Burnout & Blasen-Panik: Haben wir uns alle verrannt?', 'veroeffentlicht', NULL, '2026-07-28', 'Nach der Sommerpause: Hype-Müdigkeit, Hardwarekosten, Strategien der USA und Chinas', NULL, 36, 'Auf der Webseite', 10, 'import'
WHERE NOT EXISTS (SELECT 1 FROM studio_topics WHERE episode_number = 24);
INSERT INTO studio_topics (episode_number, title, status, recording_date, publish_date, summary, notes, duration_minutes, transcript_state, views_first_7_days, source)
SELECT 23, 'Das Schreckgespenst der IT: Warum reines Coden eine tote Fähigkeit ist', 'veroeffentlicht', NULL, '2026-06-02', 'Vibe Coding entwertet reines Programmieren; Architektur und KI-Steuerung zählen mehr', NULL, 32, 'Als Datei, noch nicht online', 4, 'import'
WHERE NOT EXISTS (SELECT 1 FROM studio_topics WHERE episode_number = 23);
INSERT INTO studio_topics (episode_number, title, status, recording_date, publish_date, summary, notes, duration_minutes, transcript_state, views_first_7_days, source)
SELECT 22, 'Der Milliarden-Crash – Warum die KI-Blase offiziell geplatzt ist!', 'veroeffentlicht', NULL, '2026-05-19', 'Generative KI wirtschaftlich geplatzt? Sora-Aus, Humane AI Pin, stille Verweigerung', NULL, 36, 'Als Datei, noch nicht online', 16, 'import'
WHERE NOT EXISTS (SELECT 1 FROM studio_topics WHERE episode_number = 22);
INSERT INTO studio_topics (episode_number, title, status, recording_date, publish_date, summary, notes, duration_minutes, transcript_state, views_first_7_days, source)
SELECT 21, 'Vom Labern zum Machen – Unser halbes Jahr als Podcast Host', 'veroeffentlicht', NULL, '2026-05-05', 'Rückblick auf sechs Monate Podcast, Hörer in 27 Ländern, Pläne', NULL, 17, 'Als Datei, noch nicht online', 12, 'import'
WHERE NOT EXISTS (SELECT 1 FROM studio_topics WHERE episode_number = 21);
INSERT INTO studio_topics (episode_number, title, status, recording_date, publish_date, summary, notes, duration_minutes, transcript_state, views_first_7_days, source)
SELECT 20, 'Die Unschuldsvermutung ist tot – Warum du bald vor der Straftat im Gefängnis landest', 'veroeffentlicht', NULL, '2026-04-21', 'Palantir, Predictive Policing, Social Scoring: Freiheit gegen Sicherheit', NULL, 38, 'Als Datei, noch nicht online', 8, 'import'
WHERE NOT EXISTS (SELECT 1 FROM studio_topics WHERE episode_number = 20);
INSERT INTO studio_topics (episode_number, title, status, recording_date, publish_date, summary, notes, duration_minutes, transcript_state, views_first_7_days, source)
SELECT 19, 'Die Dead Internet Theorie – Hören uns eigentlich nur noch Bots zu', 'veroeffentlicht', NULL, '2026-04-07', 'Bots im Netz, Streaming-Betrug, Fake-Livestreams; langsame Medien als Gegenmittel', NULL, 33, 'Als Datei, noch nicht online', 13, 'import'
WHERE NOT EXISTS (SELECT 1 FROM studio_topics WHERE episode_number = 19);
INSERT INTO studio_topics (episode_number, title, status, recording_date, publish_date, summary, notes, duration_minutes, transcript_state, views_first_7_days, source)
SELECT 18, 'Der perfekte Mord per WLAN: Wenn dein Smart Home dich hackt', 'veroeffentlicht', NULL, '2026-03-24', 'Sicherheitslücken im Smart Home und Internet der Dinge', NULL, 35, 'Auf der Webseite', 8, 'import'
WHERE NOT EXISTS (SELECT 1 FROM studio_topics WHERE episode_number = 18);
INSERT INTO studio_topics (episode_number, title, status, recording_date, publish_date, summary, notes, duration_minutes, transcript_state, views_first_7_days, source)
SELECT 17, 'Betest du schon zu ChatGPT? Warum die KI unser neuer Gott wird', 'veroeffentlicht', NULL, '2026-03-17', 'KI als Sinnstifter: KI-Kirche, ausgelagerte Lebensentscheidungen, Militär-Ethik', NULL, 52, 'Auf der Webseite', 11, 'import'
WHERE NOT EXISTS (SELECT 1 FROM studio_topics WHERE episode_number = 17);
INSERT INTO studio_topics (episode_number, title, status, recording_date, publish_date, summary, notes, duration_minutes, transcript_state, views_first_7_days, source)
SELECT 16, 'Apokalypse Now – Wenn Skynet, Matrix und 1984 Realität werden', 'veroeffentlicht', NULL, '2026-03-03', 'Science-Fiction-Szenarien und Superintelligenz im Vergleich zur Realität', NULL, 52, 'Auf der Webseite', 23, 'import'
WHERE NOT EXISTS (SELECT 1 FROM studio_topics WHERE episode_number = 16);
INSERT INTO studio_topics (episode_number, title, status, recording_date, publish_date, summary, notes, duration_minutes, transcript_state, views_first_7_days, source)
SELECT 15, 'Bye-bye "Made in Germany"? Chinas Kung-Fu-Roboter übernehmen', 'veroeffentlicht', NULL, '2026-02-25', 'Chinas Robotik-Boom gegen Europas Rückstand, Leapfrogging', NULL, 41, 'Auf der Webseite', 28, 'import'
WHERE NOT EXISTS (SELECT 1 FROM studio_topics WHERE episode_number = 15);
INSERT INTO studio_topics (episode_number, title, status, recording_date, publish_date, summary, notes, duration_minutes, transcript_state, views_first_7_days, source)
SELECT 14, 'Hilfe, wir haben unser Hirn in die Cloud geladen!', 'veroeffentlicht', NULL, '2026-02-17', 'Gedächtnis und Orientierung an Apps ausgelagert, Doomscrolling, Tracking', NULL, 38, 'Als Datei, noch nicht online', 7, 'import'
WHERE NOT EXISTS (SELECT 1 FROM studio_topics WHERE episode_number = 14);
INSERT INTO studio_topics (episode_number, title, status, recording_date, publish_date, summary, notes, duration_minutes, transcript_state, views_first_7_days, source)
SELECT 13, 'Das ökonomische Dilemma – Was passiert wenn die KI deine Identität übernimmt', 'veroeffentlicht', NULL, '2026-02-11', 'KI-Agenten handeln für uns; wer kauft noch, wenn Löhne wegfallen?', NULL, 40, 'Auf der Webseite', 9, 'import'
WHERE NOT EXISTS (SELECT 1 FROM studio_topics WHERE episode_number = 13);
INSERT INTO studio_topics (episode_number, title, status, recording_date, publish_date, summary, notes, duration_minutes, transcript_state, views_first_7_days, source)
SELECT 12, 'KI und die Liebe – Warum uns KI-Partner beziehungsunfähig machen', 'veroeffentlicht', NULL, '2026-01-20', 'Dating-Algorithmen, Chatbot-Beziehungen, Verlust echter Reibung', NULL, 37, 'Auf der Webseite', 6, 'import'
WHERE NOT EXISTS (SELECT 1 FROM studio_topics WHERE episode_number = 12);
INSERT INTO studio_topics (episode_number, title, status, recording_date, publish_date, summary, notes, duration_minutes, transcript_state, views_first_7_days, source)
SELECT 11, 'Schule gegen ChatGPT: Warum unser Schulsystem den Kampf gegen die KI verliert', 'veroeffentlicht', NULL, '2026-01-06', 'KI als Lerntutor und Schummelhilfe; neue Lehrpläne und Medienkompetenz', NULL, 35, 'Auf der Webseite', 11, 'import'
WHERE NOT EXISTS (SELECT 1 FROM studio_topics WHERE episode_number = 11);
INSERT INTO studio_topics (episode_number, title, status, recording_date, publish_date, summary, notes, duration_minutes, transcript_state, views_first_7_days, source)
SELECT 10, 'AI frisst unseren Planeten – Wie Tech-Firmen die Energiekrise befeuern', 'veroeffentlicht', NULL, '2025-12-30', 'Strom- und Wasserbedarf von KI, Atomkraft der Tech-Konzerne, Europas Abhängigkeit', NULL, 36, 'Als Datei, noch nicht online', 8, 'import'
WHERE NOT EXISTS (SELECT 1 FROM studio_topics WHERE episode_number = 10);
INSERT INTO studio_topics (episode_number, title, status, recording_date, publish_date, summary, notes, duration_minutes, transcript_state, views_first_7_days, source)
SELECT 9, 'Die digitale Enteignung – Dein PC wird unbezahlbar und du bist zum Abo gezwungen', 'veroeffentlicht', NULL, '2025-12-23', 'Steigende Hardwarepreise durch KI, Abo-Zwang bei Software und Games', NULL, 37, 'Als Datei, noch nicht online', 8, 'import'
WHERE NOT EXISTS (SELECT 1 FROM studio_topics WHERE episode_number = 9);
INSERT INTO studio_topics (episode_number, title, status, recording_date, publish_date, summary, notes, duration_minutes, transcript_state, views_first_7_days, source)
SELECT 8, 'Transhumanismus 2.0 – Die Gefahr der Selektion – Wer darf ewig leben?', 'veroeffentlicht', NULL, '2025-12-16', 'Lebensverlängerung, digitale Zwillinge, Mind-Uploading als Luxusgut', NULL, 33, 'Auf der Webseite', 10, 'import'
WHERE NOT EXISTS (SELECT 1 FROM studio_topics WHERE episode_number = 8);
INSERT INTO studio_topics (episode_number, title, status, recording_date, publish_date, summary, notes, duration_minutes, transcript_state, views_first_7_days, source)
SELECT 7, 'Transhumanismus – sind wir schon umgeben von Cyborgs?', 'veroeffentlicht', NULL, '2025-12-09', 'Implantate, Exoskelette, Insulinpumpen; Gefahr einer Zwei-Klassen-Gesellschaft', NULL, 32, 'Auf der Webseite', 19, 'import'
WHERE NOT EXISTS (SELECT 1 FROM studio_topics WHERE episode_number = 7);
INSERT INTO studio_topics (episode_number, title, status, recording_date, publish_date, summary, notes, duration_minutes, transcript_state, views_first_7_days, source)
SELECT 6, 'Die dunkle Seite der KI', 'veroeffentlicht', NULL, '2025-12-03', 'KI in den Händen von Cyberkriminellen: Deepfakes, Social Engineering, Schadcode', NULL, 38, 'Auf der Webseite', 22, 'import'
WHERE NOT EXISTS (SELECT 1 FROM studio_topics WHERE episode_number = 6);
INSERT INTO studio_topics (episode_number, title, status, recording_date, publish_date, summary, notes, duration_minutes, transcript_state, views_first_7_days, source)
SELECT 5, 'Kreativität oder Kopie? Wenn die KI zur Muse wird!', 'veroeffentlicht', NULL, '2025-11-25', 'KI-Bild-, Video- und Musikgeneratoren und das Urheberrecht', NULL, 37, 'Auf der Webseite', 24, 'import'
WHERE NOT EXISTS (SELECT 1 FROM studio_topics WHERE episode_number = 5);
INSERT INTO studio_topics (episode_number, title, status, recording_date, publish_date, summary, notes, duration_minutes, transcript_state, views_first_7_days, source)
SELECT 4, 'Dein Job gehört dem Bot! Die große Job-Ablösung', 'veroeffentlicht', NULL, '2025-11-18', 'Jobverlust durch KI und Robotik in Callcenter, Industrie und IT', NULL, 38, 'Auf der Webseite', 30, 'import'
WHERE NOT EXISTS (SELECT 1 FROM studio_topics WHERE episode_number = 4);
INSERT INTO studio_topics (episode_number, title, status, recording_date, publish_date, summary, notes, duration_minutes, transcript_state, views_first_7_days, source)
SELECT 3, 'Revolution 4.0 – KI transformiert Medizin, Finanzen und Logistik', 'veroeffentlicht', NULL, '2025-11-11', 'KI in Chirurgie, Diagnostik, Finanzen, Landwirtschaft, Logistik; BlackRocks Aladdin', NULL, 31, 'Auf der Webseite', 22, 'import'
WHERE NOT EXISTS (SELECT 1 FROM studio_topics WHERE episode_number = 3);
INSERT INTO studio_topics (episode_number, title, status, recording_date, publish_date, summary, notes, duration_minutes, transcript_state, views_first_7_days, source)
SELECT 2, 'KI ist überall – vom Fake-Video im Feed bis zur perfekten E-Mail', 'veroeffentlicht', NULL, '2025-11-04', 'AI Slop und Deepfakes in sozialen Medien, positive Anwendungen', NULL, 37, 'Auf der Webseite', 25, 'import'
WHERE NOT EXISTS (SELECT 1 FROM studio_topics WHERE episode_number = 2);
INSERT INTO studio_topics (episode_number, title, status, recording_date, publish_date, summary, notes, duration_minutes, transcript_state, views_first_7_days, source)
SELECT 1, 'Die Zukunft ist da – und sie kocht und fährt für uns!', 'veroeffentlicht', NULL, '2025-10-28', 'Robotik im Alltag: Wok-Roboter, autonome Flugtaxis', NULL, 32, 'Auf der Webseite', 22, 'import'
WHERE NOT EXISTS (SELECT 1 FROM studio_topics WHERE episode_number = 1);
INSERT INTO studio_topics (episode_number, title, status, recording_date, publish_date, summary, notes, duration_minutes, transcript_state, views_first_7_days, source)
SELECT NULL, 'Rohstoffe & Lieferketten: Vom Silizium in der Mine bis zum Chip', 'vorschlag', NULL, NULL, NULL, 'Warum: In #9 ausdrücklich vertagt („eigene Folge“, „Umwelt und Technologie“); Rohstoffe in 9 Folgen erwähnt
Erwähnt in Folgen: 1, 3, 9, 10, 15, 23, 27, 29, 32
Am nächsten dran: #10 (Energie), #32 (Chips)
Einschätzung: Stark', NULL, NULL, NULL, 'import'
WHERE NOT EXISTS (SELECT 1 FROM studio_topics WHERE episode_number IS NULL AND title = 'Rohstoffe & Lieferketten: Vom Silizium in der Mine bis zum Chip');
INSERT INTO studio_topics (episode_number, title, status, recording_date, publish_date, summary, notes, duration_minutes, transcript_state, views_first_7_days, source)
SELECT NULL, 'EU AI Act: Was die KI-Regulierung wirklich verändert', 'vorschlag', NULL, NULL, NULL, 'Warum: Regulierung in 10 Folgen angesprochen, in #24 13-mal, aber nie eigene Folge
Erwähnt in Folgen: 4, 5, 6, 12, 16, 18, 19, 24, 27, 29
Am nächsten dran: #24 (KI-Burnout)
Einschätzung: Stark', NULL, NULL, NULL, 'import'
WHERE NOT EXISTS (SELECT 1 FROM studio_topics WHERE episode_number IS NULL AND title = 'EU AI Act: Was die KI-Regulierung wirklich verändert');
INSERT INTO studio_topics (episode_number, title, status, recording_date, publish_date, summary, notes, duration_minutes, transcript_state, views_first_7_days, source)
SELECT NULL, 'Kindheit im KI-Zeitalter: Spielzeug, Social Media, Erziehung', 'vorschlag', NULL, NULL, NULL, 'Warum: Kinder/Jugend in 19 Folgen, mehr als jedes andere Thema; bisher nur Schule (#11)
Erwähnt in Folgen: 5–9, 11, 12, 14, 15, 17–19, 21, 24, 25, 28, 30–32
Am nächsten dran: #11 (Schule)
Einschätzung: Stark', NULL, NULL, NULL, 'import'
WHERE NOT EXISTS (SELECT 1 FROM studio_topics WHERE episode_number IS NULL AND title = 'Kindheit im KI-Zeitalter: Spielzeug, Social Media, Erziehung');
INSERT INTO studio_topics (episode_number, title, status, recording_date, publish_date, summary, notes, duration_minutes, transcript_state, views_first_7_days, source)
SELECT NULL, 'Der Algorithmus entscheidet: Wie Social Media unser Denken formt', 'vorschlag', NULL, NULL, NULL, 'Warum: Social Media/TikTok in 19 Folgen, aber keine eigene Folge
Erwähnt in Folgen: 2, 5–8, 13–15, 17, 19, 20, 22–25, 27, 30–32
Am nächsten dran: #19 (Dead Internet)
Einschätzung: Stark', NULL, NULL, NULL, 'import'
WHERE NOT EXISTS (SELECT 1 FROM studio_topics WHERE episode_number IS NULL AND title = 'Der Algorithmus entscheidet: Wie Social Media unser Denken formt');
INSERT INTO studio_topics (episode_number, title, status, recording_date, publish_date, summary, notes, duration_minutes, transcript_state, views_first_7_days, source)
SELECT NULL, 'KI-Agenten im Alltag: Was können sie heute wirklich?', 'vorschlag', NULL, NULL, NULL, 'Warum: Agenten in 12 Folgen, oft im Ausblick; #13 nur ökonomisch
Erwähnt in Folgen: 2, 4, 6, 13, 16, 17, 22–24, 26, 27, 29
Am nächsten dran: #13 (Ökonomisches Dilemma)
Einschätzung: Stark', NULL, NULL, NULL, 'import'
WHERE NOT EXISTS (SELECT 1 FROM studio_topics WHERE episode_number IS NULL AND title = 'KI-Agenten im Alltag: Was können sie heute wirklich?');
INSERT INTO studio_topics (episode_number, title, status, recording_date, publish_date, summary, notes, duration_minutes, transcript_state, views_first_7_days, source)
SELECT NULL, 'Der vermessene Mensch: Smartwatch, Ring & Gesundheitsdaten', 'vorschlag', NULL, NULL, NULL, 'Warum: Wearables in 11 Folgen nebenbei, nie Hauptthema
Erwähnt in Folgen: 6, 12–18, 20, 25, 26
Am nächsten dran: #14 (Hirn in der Cloud)
Einschätzung: Gut', NULL, NULL, NULL, 'import'
WHERE NOT EXISTS (SELECT 1 FROM studio_topics WHERE episode_number IS NULL AND title = 'Der vermessene Mensch: Smartwatch, Ring & Gesundheitsdaten');
INSERT INTO studio_topics (episode_number, title, status, recording_date, publish_date, summary, notes, duration_minutes, transcript_state, views_first_7_days, source)
SELECT NULL, 'Demokratie unter Druck: Desinformation, Deepfakes, Wahlen', 'vorschlag', NULL, NULL, NULL, 'Warum: In 6 Folgen gestreift, Deepfakes in #2 und #5; nie eigene Folge
Erwähnt in Folgen: 2, 5, 6, 18, 20, 25, 30
Am nächsten dran: #2, #6
Einschätzung: Gut', NULL, NULL, NULL, 'import'
WHERE NOT EXISTS (SELECT 1 FROM studio_topics WHERE episode_number IS NULL AND title = 'Demokratie unter Druck: Desinformation, Deepfakes, Wahlen');
INSERT INTO studio_topics (episode_number, title, status, recording_date, publish_date, summary, notes, duration_minutes, transcript_state, views_first_7_days, source)
SELECT NULL, 'Krypto 2026: Was ist vom Hype übrig?', 'vorschlag', NULL, NULL, NULL, 'Warum: Euer Podcast-Text verspricht „KI, Klima oder Kryptowährungen“, eine Krypto-Folge gibt es noch nicht; nur in #18, #19, #21 erwähnt
Erwähnt in Folgen: 18, 19, 21
Am nächsten dran: keine
Einschätzung: Gut', NULL, NULL, NULL, 'import'
WHERE NOT EXISTS (SELECT 1 FROM studio_topics WHERE episode_number IS NULL AND title = 'Krypto 2026: Was ist vom Hype übrig?');
INSERT INTO studio_topics (episode_number, title, status, recording_date, publish_date, summary, notes, duration_minutes, transcript_state, views_first_7_days, source)
SELECT NULL, 'Babelfisch ist da: Braucht noch jemand Fremdsprachen?', 'vorschlag', NULL, NULL, NULL, 'Warum: Echtzeit-Übersetzung in 9 Folgen, besonders #2 und #4
Erwähnt in Folgen: 2, 3, 4, 7, 11, 14, 16, 25, 28
Am nächsten dran: keine
Einschätzung: Gut', NULL, NULL, NULL, 'import'
WHERE NOT EXISTS (SELECT 1 FROM studio_topics WHERE episode_number IS NULL AND title = 'Babelfisch ist da: Braucht noch jemand Fremdsprachen?');
INSERT INTO studio_topics (episode_number, title, status, recording_date, publish_date, summary, notes, duration_minutes, transcript_state, views_first_7_days, source)
SELECT NULL, 'Robotaxis: Warum fährt in Deutschland noch keins?', 'vorschlag', NULL, NULL, NULL, 'Warum: Autonomes Fahren in 6 Folgen, #1 nur als Ausblick
Erwähnt in Folgen: 1, 4, 6, 10, 18, 20
Am nächsten dran: #1 (Die Zukunft ist da)
Einschätzung: Gut', NULL, NULL, NULL, 'import'
WHERE NOT EXISTS (SELECT 1 FROM studio_topics WHERE episode_number IS NULL AND title = 'Robotaxis: Warum fährt in Deutschland noch keins?');
INSERT INTO studio_topics (episode_number, title, status, recording_date, publish_date, summary, notes, duration_minutes, transcript_state, views_first_7_days, source)
SELECT NULL, 'Open Source gegen Big Tech: Wer gewinnt das KI-Rennen?', 'vorschlag', NULL, NULL, NULL, 'Warum: Open Source in 6 Folgen, in #26 6-mal
Erwähnt in Folgen: 9, 10, 24, 26, 28, 32
Am nächsten dran: #26
Einschätzung: Mittel', NULL, NULL, NULL, 'import'
WHERE NOT EXISTS (SELECT 1 FROM studio_topics WHERE episode_number IS NULL AND title = 'Open Source gegen Big Tech: Wer gewinnt das KI-Rennen?');
INSERT INTO studio_topics (episode_number, title, status, recording_date, publish_date, summary, notes, duration_minutes, transcript_state, views_first_7_days, source)
SELECT NULL, 'Digitales Weiterleben: Sterblichkeit und digitaler Nachlass', 'vorschlag', NULL, NULL, NULL, 'Warum: In #5 ausdrücklich fürs „nächste Mal“ vorgemerkt (Paul-Walker-Beispiel)
Erwähnt in Folgen: 5, 8
Am nächsten dran: #8 (Transhumanismus 2.0)
Einschätzung: Mittel, teils schon in #8', NULL, NULL, NULL, 'import'
WHERE NOT EXISTS (SELECT 1 FROM studio_topics WHERE episode_number IS NULL AND title = 'Digitales Weiterleben: Sterblichkeit und digitaler Nachlass');
INSERT INTO studio_topics (episode_number, title, status, recording_date, publish_date, summary, notes, duration_minutes, transcript_state, views_first_7_days, source)
SELECT NULL, 'Roboter in der Pflege: Hilfe oder Abschiebung?', 'vorschlag', NULL, NULL, NULL, 'Warum: Pflege in 4 Folgen kurz erwähnt, Einsamkeit in 5 Folgen
Erwähnt in Folgen: 9, 12–14, 17–19, 26
Am nächsten dran: #12 (KI und Liebe)
Einschätzung: Mittel', NULL, NULL, NULL, 'import'
WHERE NOT EXISTS (SELECT 1 FROM studio_topics WHERE episode_number IS NULL AND title = 'Roboter in der Pflege: Hilfe oder Abschiebung?');
INSERT INTO studio_topics (episode_number, title, status, recording_date, publish_date, summary, notes, duration_minutes, transcript_state, views_first_7_days, source)
SELECT NULL, 'KI im Gaming: Spiele, die sich selbst schreiben', 'vorschlag', NULL, NULL, NULL, 'Warum: Gaming in 5 Folgen nebenbei
Erwähnt in Folgen: 6, 9, 16, 19, 22
Am nächsten dran: #9 (Digitale Enteignung)
Einschätzung: Mittel', NULL, NULL, NULL, 'import'
WHERE NOT EXISTS (SELECT 1 FROM studio_topics WHERE episode_number IS NULL AND title = 'KI im Gaming: Spiele, die sich selbst schreiben');
INSERT INTO studio_topics (episode_number, title, status, recording_date, publish_date, summary, notes, duration_minutes, transcript_state, views_first_7_days, source)
SELECT NULL, 'Quantencomputer: Der nächste Hype oder die nächste Revolution?', 'vorschlag', NULL, NULL, NULL, 'Warum: Nur einmal erwähnt (#17) – echtes Neuland für euch
Erwähnt in Folgen: 17
Am nächsten dran: keine
Einschätzung: Neuland', NULL, NULL, NULL, 'import'
WHERE NOT EXISTS (SELECT 1 FROM studio_topics WHERE episode_number IS NULL AND title = 'Quantencomputer: Der nächste Hype oder die nächste Revolution?');
COMMIT;
