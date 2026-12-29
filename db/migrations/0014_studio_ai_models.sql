-- KI wie in ownlevel: eine gepflegte Liste kostenloser OpenRouter-Modelle und ein
-- Zaehler fuer das Tageslimit. Das aktive Modell steht in studio_ai_settings.model.
CREATE TABLE studio_ai_models (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  model_id text NOT NULL UNIQUE,
  label text NOT NULL,
  context_tokens integer,
  added_by_email text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Jeder Aufruf, der wirklich an OpenRouter ging (auch Ausweichversuche), je Tag (UTC).
CREATE TABLE studio_ai_usage (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  day date NOT NULL UNIQUE,
  requests integer NOT NULL DEFAULT 0
);

-- Ein frueher von Hand eingetragenes Modell steht nicht auf der Liste.
UPDATE studio_ai_settings SET model = '' WHERE id = 1;
