-- Stella, Etappe 1: Besitzer, Sitzungen, Audit, Projekte.
-- Aufzaehlungen als text + CHECK (Spec: erweiterbar ohne Datenmigration).

create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  password_hash text,
  created_at timestamptz not null default now()
);
create unique index if not exists users_email_lower on users (lower(email));

create table if not exists sessions (
  token_hash text primary key,
  user_id uuid not null references users(id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

-- Wer hat wann was geaendert. Kein Fremdschluessel auf das Objekt: das Protokoll
-- ueberlebt das Loeschen.
create table if not exists audit_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references users(id) on delete set null,
  via text not null default 'session' check (via in ('session', 'token', 'cli')),
  action text not null,
  entity text not null,
  entity_id uuid,
  data jsonb,
  created_at timestamptz not null default now()
);
create index if not exists audit_events_created on audit_events (created_at desc);

create table if not exists projects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references users(id) on delete cascade,
  name text not null check (length(name) between 1 and 120),
  -- Nach der Anlage unveraenderlich (Trigger unten).
  type text not null check (type in ('avatar', 'brand')),
  description text not null default '',
  approval_required boolean not null default false,
  llm_model text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function projects_type_immutable() returns trigger as $$
begin
  if new.type <> old.type then
    raise exception 'Der Projekttyp kann nach der Anlage nicht mehr geaendert werden.' using errcode = 'P0001';
  end if;
  return new;
end;
$$ language plpgsql;

drop trigger if exists projects_type_immutable on projects;
create trigger projects_type_immutable before update on projects
  for each row execute function projects_type_immutable();
