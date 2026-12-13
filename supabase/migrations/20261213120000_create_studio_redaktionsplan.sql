/*
  # Studio Stufe 1: Redaktionsplan mit Freigabe zu zweit

  Eigenes Modul, getrennt von den öffentlichen Tabellen (Präfix studio_).
  Zugriff nur für Admins (bestehende Funktion is_admin()).

  1. studio_members        Patrick und Tobias, Zuordnung E-Mail -> Name
  2. studio_topics         Themen und Folgen (Planung, Archiv, Ideen)
  3. studio_approvals      Freigabe pro Thema und Person: gruen / gelb / rot
  4. studio_topic_history  Versionsverlauf, automatisch per Trigger

  Sicherheit
  - RLS auf allen Tabellen, nur is_admin()
  - Freigaben darf jede Person nur für sich selbst setzen
  - Verlauf kann niemand direkt schreiben oder ändern, nur der Trigger

  Die Datei kann gefahrlos mehrfach ausgeführt werden: Sie entfernt nur
  ihre eigenen Policies und Trigger und legt sie neu an; Daten bleiben erhalten.
*/

-- 1. Mitglieder -----------------------------------------------------------
CREATE TABLE IF NOT EXISTS studio_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE studio_members ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins lesen Mitglieder" ON studio_members;
CREATE POLICY "Admins lesen Mitglieder"
  ON studio_members FOR SELECT TO authenticated
  USING (is_admin());

-- Mitglieder werden nur per SQL angelegt (siehe supabase/seed/studio_members.example.sql).

CREATE OR REPLACE FUNCTION studio_member_id()
RETURNS uuid
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT id FROM studio_members
  WHERE lower(email) = lower((select auth.jwt()) ->> 'email');
$$;

-- 2. Themen und Folgen ------------------------------------------------------
CREATE TABLE IF NOT EXISTS studio_topics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  episode_number integer,
  title text NOT NULL CHECK (length(trim(title)) > 0),
  status text NOT NULL DEFAULT 'vorschlag'
    CHECK (status IN ('vorschlag', 'angenommen', 'in_arbeit', 'veroeffentlicht', 'abgelehnt')),
  recording_date date,
  publish_date date,
  summary text,
  notes text,
  duration_minutes integer CHECK (duration_minutes IS NULL OR duration_minutes >= 0),
  transcript_state text,
  views_first_7_days integer CHECK (views_first_7_days IS NULL OR views_first_7_days >= 0),
  source text NOT NULL DEFAULT 'team' CHECK (source IN ('team', 'ki', 'import')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by_email text
);

CREATE UNIQUE INDEX IF NOT EXISTS studio_topics_episode_number_key
  ON studio_topics (episode_number) WHERE episode_number IS NOT NULL;

ALTER TABLE studio_topics ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins lesen Themen" ON studio_topics;
CREATE POLICY "Admins lesen Themen"   ON studio_topics FOR SELECT TO authenticated USING (is_admin());
DROP POLICY IF EXISTS "Admins legen Themen an" ON studio_topics;
CREATE POLICY "Admins legen Themen an" ON studio_topics FOR INSERT TO authenticated WITH CHECK (is_admin());
DROP POLICY IF EXISTS "Admins ändern Themen" ON studio_topics;
CREATE POLICY "Admins ändern Themen"  ON studio_topics FOR UPDATE TO authenticated USING (is_admin()) WITH CHECK (is_admin());
DROP POLICY IF EXISTS "Admins löschen Themen" ON studio_topics;
CREATE POLICY "Admins löschen Themen" ON studio_topics FOR DELETE TO authenticated USING (is_admin());

-- 3. Freigaben --------------------------------------------------------------
CREATE TABLE IF NOT EXISTS studio_approvals (
  topic_id uuid NOT NULL REFERENCES studio_topics(id) ON DELETE CASCADE,
  member_id uuid NOT NULL REFERENCES studio_members(id) ON DELETE CASCADE,
  color text NOT NULL CHECK (color IN ('gruen', 'gelb', 'rot')),
  comment text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (topic_id, member_id),
  -- Bei Gelb oder Rot ist ein Kommentar Pflicht
  CONSTRAINT studio_approvals_comment_required
    CHECK (color = 'gruen' OR length(trim(coalesce(comment, ''))) > 0)
);

ALTER TABLE studio_approvals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins lesen Freigaben" ON studio_approvals;
CREATE POLICY "Admins lesen Freigaben"
  ON studio_approvals FOR SELECT TO authenticated
  USING (is_admin());

DROP POLICY IF EXISTS "Eigene Freigabe setzen" ON studio_approvals;
CREATE POLICY "Eigene Freigabe setzen"
  ON studio_approvals FOR INSERT TO authenticated
  WITH CHECK (is_admin() AND member_id = studio_member_id());

DROP POLICY IF EXISTS "Eigene Freigabe ändern" ON studio_approvals;
CREATE POLICY "Eigene Freigabe ändern"
  ON studio_approvals FOR UPDATE TO authenticated
  USING (is_admin() AND member_id = studio_member_id())
  WITH CHECK (is_admin() AND member_id = studio_member_id());

DROP POLICY IF EXISTS "Eigene Freigabe zurücknehmen" ON studio_approvals;
CREATE POLICY "Eigene Freigabe zurücknehmen"
  ON studio_approvals FOR DELETE TO authenticated
  USING (is_admin() AND member_id = studio_member_id());

-- 4. Versionsverlauf --------------------------------------------------------
CREATE TABLE IF NOT EXISTS studio_topic_history (
  id bigserial PRIMARY KEY,
  topic_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('angelegt', 'geaendert', 'geloescht', 'freigabe')),
  field text,
  old_value text,
  new_value text,
  changed_by_email text,
  changed_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS studio_topic_history_topic_idx
  ON studio_topic_history (topic_id, changed_at DESC);

ALTER TABLE studio_topic_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins lesen Verlauf" ON studio_topic_history;
CREATE POLICY "Admins lesen Verlauf"
  ON studio_topic_history FOR SELECT TO authenticated
  USING (is_admin());
-- Keine INSERT/UPDATE/DELETE-Policies: nur die Trigger-Funktion schreibt.

CREATE OR REPLACE FUNCTION studio_log_topic_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  actor text := (select auth.jwt()) ->> 'email';
  col text;
  old_val text;
  new_val text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO studio_topic_history (topic_id, action, new_value, changed_by_email)
    VALUES (NEW.id, 'angelegt', NEW.title, actor);
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    INSERT INTO studio_topic_history (topic_id, action, old_value, changed_by_email)
    VALUES (OLD.id, 'geloescht', OLD.title, actor);
    RETURN OLD;
  END IF;

  FOREACH col IN ARRAY ARRAY[
    'episode_number', 'title', 'status', 'recording_date', 'publish_date', 'summary',
    'notes', 'duration_minutes', 'transcript_state', 'views_first_7_days'
  ] LOOP
    EXECUTE format('SELECT ($1).%I::text, ($2).%I::text', col, col)
      INTO old_val, new_val USING OLD, NEW;
    IF old_val IS DISTINCT FROM new_val THEN
      INSERT INTO studio_topic_history (topic_id, action, field, old_value, new_value, changed_by_email)
      VALUES (NEW.id, 'geaendert', col, old_val, new_val, actor);
    END IF;
  END LOOP;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION studio_set_updated()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  NEW.updated_by_email := (select auth.jwt()) ->> 'email';
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS studio_topics_set_updated ON studio_topics;
CREATE TRIGGER studio_topics_set_updated
  BEFORE UPDATE ON studio_topics
  FOR EACH ROW EXECUTE FUNCTION studio_set_updated();

DROP TRIGGER IF EXISTS studio_topics_history ON studio_topics;
CREATE TRIGGER studio_topics_history
  AFTER INSERT OR UPDATE OR DELETE ON studio_topics
  FOR EACH ROW EXECUTE FUNCTION studio_log_topic_change();

CREATE OR REPLACE FUNCTION studio_log_approval_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  who text;
BEGIN
  SELECT name INTO who FROM studio_members
   WHERE id = COALESCE(NEW.member_id, OLD.member_id);
  INSERT INTO studio_topic_history (topic_id, action, field, old_value, new_value, changed_by_email)
  VALUES (
    COALESCE(NEW.topic_id, OLD.topic_id),
    'freigabe',
    who,
    CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE OLD.color || coalesce(': ' || OLD.comment, '') END,
    CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE NEW.color || coalesce(': ' || NEW.comment, '') END,
    (select auth.jwt()) ->> 'email'
  );
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS studio_approvals_history ON studio_approvals;
CREATE TRIGGER studio_approvals_history
  AFTER INSERT OR UPDATE OR DELETE ON studio_approvals
  FOR EACH ROW EXECUTE FUNCTION studio_log_approval_change();

-- Funktionen nicht für anonyme Aufrufer freigeben
REVOKE ALL ON FUNCTION studio_member_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION studio_member_id() TO authenticated;
