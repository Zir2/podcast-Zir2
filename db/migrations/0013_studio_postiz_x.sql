-- Übergabe an ein Veröffentlichungs-Werkzeug (zuerst Postiz) und X als Kanal
-- (Wunsch Patrick, 17.12.2026):
-- 1. X als sechster Social-Media-Kanal.
-- 2. Merker am Beitrag, ob, wann und wohin er als Entwurf übergeben wurde.
--    Bewusst neutral benannt (handoff_*): Das Studio muss auch ohne Postiz
--    funktionieren, und das Ziel soll später wechseln können (z. B. Stella).
-- 3. Kanalregel für X in der KI-Vorlage 'social' (nur unveränderte Standard-Vorlage).

alter table studio_social_posts drop constraint if exists studio_social_posts_platform_check;
alter table studio_social_posts add constraint studio_social_posts_platform_check
  check (platform in ('tiktok', 'instagram', 'facebook', 'youtube_shorts', 'linkedin', 'x'));

alter table studio_social_posts add column if not exists handoff_target text;
alter table studio_social_posts add column if not exists handoff_ref text;
alter table studio_social_posts add column if not exists handoff_at timestamptz;
alter table studio_social_posts add column if not exists handoff_note text;

update studio_prompt_templates set
  system_prompt = replace(system_prompt,
    E'offener Diskussionsfrage am Ende, höchstens 3 Hashtags.',
    E'offener Diskussionsfrage am Ende, höchstens 3 Hashtags.\n  * x: „aufhaenger“ als zugespitzter erster Satz, „text“ ein bis zwei kurze Sätze mit Hinweis auf die ganze Folge; Aufhänger, Text und Hashtags zusammen höchstens 250 Zeichen, 1 bis 2 Hashtags.'),
  updated_at = now()
where key = 'social'
  and updated_by_email is null
  and position('  * x:' in system_prompt) = 0;
