-- Stella, Etappe 4: API-Schluessel (Spec 2). Gespeichert wird nur der sha256-Hash,
-- der Klartext wird einmal bei der Ausgabe gezeigt.
-- project_id null = besitzerweit (so maechtig wie das Passwort),
-- sonst projektgebunden: nur die Medien-/Posting-Flaeche dieses Projekts.
-- Ein geloeschtes Projekt nimmt seine Schluessel mit (cascade).
create table if not exists api_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  project_id uuid references projects(id) on delete cascade,
  name text not null check (length(name) between 1 and 120),
  token_hash text not null unique,
  -- erste Zeichen zum Wiedererkennen in der Liste (kein Geheimnis)
  prefix text not null,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
create index if not exists api_tokens_user on api_tokens (user_id, created_at);
