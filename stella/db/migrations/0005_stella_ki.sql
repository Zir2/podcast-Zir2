-- Stella, Etappe 5: KI (manuelle Prompts, Vorschlaege ueber OpenRouter), Nutzung,
-- Modellprofile, Insights von Hand.
-- Der OpenRouter-Schluessel steht nur als Umgebungsvariable, nie in der Datenbank.

-- Einstellungen je Besitzer: Standardmodell und Monatsgrenze fuer KI-Kosten.
create table if not exists ai_settings (
  user_id uuid primary key references users(id) on delete cascade,
  default_model text not null default '' check (length(default_model) <= 200),
  monthly_limit_usd numeric(10, 2) not null default 5 check (monthly_limit_usd >= 0),
  updated_at timestamptz not null default now()
);

-- Modellprofile: die Auswahlliste fuer Standard- und Projektmodell.
create table if not exists model_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  name text not null check (length(name) between 1 and 120),
  model text not null check (length(model) between 1 and 200),
  note text not null default '' check (length(note) <= 2000),
  created_at timestamptz not null default now(),
  unique (user_id, model)
);

-- Manuelle Prompts (Spec 8, MANUAL): Stella baut den Prompt, ein Mensch nutzt ihn
-- woanders und traegt das Ergebnis als Medium-Link ein (asset_id).
create table if not exists prompts (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  post_id uuid not null references posts(id) on delete cascade,
  kind text not null check (kind in ('image', 'video')),
  text text not null check (length(text) between 1 and 20000),
  asset_id uuid references assets(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists prompts_post on prompts (post_id, created_at desc);

-- KI-Auftraege (Spec 8, AUTO): pending -> running -> done | failed.
-- Die Oberflaeche fragt den Stand ab (kein SSE, bewusste Abweichung).
create table if not exists generation_jobs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  campaign_id uuid references campaigns(id) on delete set null,
  post_id uuid references posts(id) on delete cascade,
  kind text not null check (kind in ('campaign_ideas', 'campaign_posts')),
  status text not null default 'pending' check (status in ('pending', 'running', 'done', 'failed')),
  model text not null default '',
  input jsonb not null default '{}',
  result jsonb,
  error text,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz
);
create index if not exists generation_jobs_project on generation_jobs (project_id, created_at desc);

-- Jeder KI-Aufruf mit Kosten. Ueberlebt das Loeschen von Projekt und Auftrag,
-- damit die Monatssumme stimmt.
create table if not exists ai_usage (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references users(id) on delete set null,
  project_id uuid references projects(id) on delete set null,
  job_id uuid references generation_jobs(id) on delete set null,
  kind text not null default '',
  model text not null default '',
  tokens_in integer,
  tokens_out integer,
  cost_usd numeric(12, 6),
  ok boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists ai_usage_created on ai_usage (created_at desc);
create index if not exists ai_usage_user_created on ai_usage (user_id, created_at);

-- Insights (Spec: Zahlen je Kanal von Hand). Ein Stand je Kanal und Tag; ein
-- geloeschter Kanal laesst seine Zahlen stehen (Spec 4.3: set null).
create table if not exists insight_snapshots (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  channel_id uuid references channels(id) on delete set null,
  measured_on date not null,
  followers integer check (followers is null or followers >= 0),
  views integer check (views is null or views >= 0),
  likes integer check (likes is null or likes >= 0),
  comments integer check (comments is null or comments >= 0),
  shares integer check (shares is null or shares >= 0),
  note text not null default '' check (length(note) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists insight_snapshots_channel_day on insight_snapshots (channel_id, measured_on)
  where channel_id is not null;
create index if not exists insight_snapshots_project on insight_snapshots (project_id, measured_on);
