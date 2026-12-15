-- Zugangsschluessel fuer das Studio ohne Browser-Login
--
-- Fuer den Studio-Connector (tools/mcp-studio) und andere Programme, die das
-- Studio ueber /api/admin/studio ansprechen sollen (Claude, ChatGPT, Gemini ...).
-- Ein Schluessel gilt NUR fuer /api/admin/studio, nicht fuer Backup, Links
-- oder Analytics. In der Datenbank steht nur der SHA-256-Hash; den Klartext
-- zeigt der Befehl `npm run studio:token` genau einmal an.
--
-- Bewusst nicht im Backup (wie admin_sessions): Nach einem Import legt man
-- neue Schluessel an.

create table studio_api_tokens (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 100),
  token_hash text not null unique,
  admin_id uuid not null references admin_users (id) on delete cascade,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);

create index studio_api_tokens_admin_idx on studio_api_tokens (admin_id);
