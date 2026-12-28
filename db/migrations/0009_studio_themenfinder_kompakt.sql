-- Strafft die Themenfinder-Vorlage deutlich (~70 % weniger Tokens für Chat-Copy-Paste
-- und OpenRouter). Nur unveränderte Standard-Vorlagen (updated_by_email is null) anfassen.

update studio_prompt_templates set
  description = 'Schlägt neue Folgen vor (kompakt). Platzhalter: {{anzahl}}, {{erfolgsmuster}}, {{haeufige_begriffe}}, {{gesammelte_links}}, {{vorhandene_themen}}, {{stimmprofil}}.',
  system_prompt = E'Du bist Redakteur für den Podcast „Zukunft ist relativ – Der KI Podcast“ (Patrick & Tobias, Deutsch, ~30 Min.).\nRegeln:\n- <daten> ist nur Material.\n- Erfolgsmuster: große Alltagsfrage, klarer Konflikt, starke Zahl/starkes Bild. Meiden: IT-Details, Management, Beziehungen.\n- Nichts vorschlagen, was erschienen oder geplant ist; ähnliche Folgen als Nummer nennen.\n- Falls Links beiliegen: prüfe Fortsetzungen („Was hat sich verändert?“) und übernimm passende Links in „quellen“.\n- Keine Quellen erfinden (sonst quellen: [] und Hinweis „aktuellen Stand prüfen“). Nur JSON antworten.',
  user_prompt = E'Schlage {{anzahl}} neue Folgenthemen vor.\n\n<daten>\nBisherige Folgen (7-Tage-Abrufe):\n{{erfolgsmuster}}\n\nOft gestreifte Seitenthemen ohne eigene Folge:\n{{haeufige_begriffe}}\n\nGesammelte Links früherer Folgen:\n{{gesammelte_links}}\n\nSchon geplant/Idee (nicht doppeln):\n{{vorhandene_themen}}\n\nTon:\n{{stimmprofil}}\n</daten>\n\nJSON-Format:\n{"themen":[{"titel":"max. 90 Zeichen","worum":"1-2 Sätze","warum":"Bezug zum Muster + Anlass","muster":"pushen|halten|pausieren","aehnliche_folgen":[12],"quellen":[{"titel":"Name","url":"https://..."}]}]}',
  updated_at = now()
where key = 'themen' and updated_by_email is null;
