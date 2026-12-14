-- Ausgangsschema fuer das eigene Postgres (Umzug weg von Supabase).
--
-- Entspricht dem Endstand von supabase/migrations/, ohne die Supabase-Teile:
-- keine RLS-Policies, keine Rollen anon/authenticated, kein auth.users,
-- kein pg_cron. Wer was lesen und schreiben darf, entscheidet jetzt die API
-- in server/ - die Datenbank ist von aussen nicht erreichbar.
--
-- Die Laengen-Checks entsprechen den frueheren RLS-Bedingungen fuer
-- anonyme Schreibzugriffe (Analytics).

create table admin_users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  created_at timestamptz default now(),
  -- verwies in Supabase auf auth.users; bleibt nur fuer den Backup-Import
  created_by uuid,
  -- scrypt-Hash, gesetzt per `npm run admin:password`.
  -- null = noch kein Passwort, Login nicht moeglich.
  password_hash text
);

create unique index admin_users_email_lower_idx on admin_users (lower(email));

create table admin_sessions (
  -- sha256 des Cookie-Tokens; das Token selbst steht nirgends in der DB
  token_hash text primary key,
  admin_id uuid not null references admin_users (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create index admin_sessions_admin_id_idx on admin_sessions (admin_id);
create index admin_sessions_expires_at_idx on admin_sessions (expires_at);

create table episodes (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  episode integer not null,
  duration text not null,
  duration_minutes integer not null,
  description text not null,
  published_date timestamptz not null,
  audio_url text not null,
  cover_image text not null,
  created_at timestamptz default now(),
  guid text unique,
  rss_imported_at timestamptz,
  is_preview boolean not null default false,
  episode_url text
);

create index episodes_published_date_idx on episodes (published_date desc);
create index episodes_episode_idx on episodes (episode);

create table episode_transcriptions (
  id uuid primary key default gen_random_uuid(),
  episode_id uuid not null unique references episodes (id) on delete cascade,
  transcription_text text not null,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table episode_links (
  id uuid primary key default gen_random_uuid(),
  episode_id uuid not null references episodes (id) on delete cascade,
  title text not null,
  url text not null,
  description text default '',
  display_order integer not null default 0,
  created_at timestamptz default now()
);

create index episode_links_episode_id_idx on episode_links (episode_id);

create table rss_sync_log (
  id uuid primary key default gen_random_uuid(),
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  status text not null default 'running',
  episodes_added integer default 0,
  episodes_updated integer default 0,
  episodes_total integer default 0,
  error_message text,
  created_at timestamptz default now()
);

create index rss_sync_log_started_at_idx on rss_sync_log (started_at desc);

-- Analytics: bewusst ohne Fremdschluessel auf analytics_sessions. Im
-- Altbestand gibt es Seitenaufrufe, deren Session nie angelegt wurde.
create table analytics_sessions (
  id uuid primary key default gen_random_uuid(),
  session_id text unique not null check (length(session_id) between 1 and 100),
  created_at timestamptz not null default now(),
  last_activity timestamptz not null default now(),
  user_agent text,
  screen_width int,
  screen_height int,
  referrer text,
  consent_given boolean not null default true
);

create index analytics_sessions_created_at_idx on analytics_sessions (created_at desc);

create table analytics_page_views (
  id uuid primary key default gen_random_uuid(),
  session_id text not null,
  page_path text not null check (length(page_path) between 1 and 500),
  page_title text,
  created_at timestamptz not null default now(),
  duration_seconds int
);

create index analytics_page_views_created_at_idx on analytics_page_views (created_at desc);

create table analytics_events (
  id uuid primary key default gen_random_uuid(),
  session_id text not null,
  event_type text not null check (length(event_type) between 1 and 100),
  event_data jsonb,
  created_at timestamptz not null default now()
);

create index analytics_events_created_at_idx on analytics_events (created_at desc);
