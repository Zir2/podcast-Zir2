-- Stella, Etappe 2: Profile (avatar/brand), Kanaele, Kampagnen, Beitraege.
-- Loeschverhalten nach Spec 4.3: eine Kampagne oder ein Kanal ist eine Zuordnung,
-- kein Besitz (set null); was zum Projekt gehoert, geht mit ihm (cascade).

-- avatar ---------------------------------------------------------------------
create table if not exists persona_profiles (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null unique references projects(id) on delete cascade,
  display_name text not null default '',
  background text not null default '',
  personality text not null default '',
  voice text not null default '',
  values_beliefs text not null default '',
  dont text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists visual_dnas (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null unique references projects(id) on delete cascade,
  appearance text not null default '',
  style text not null default '',
  colors text not null default '',
  camera text not null default '',
  negative text not null default '',
  references_text text not null default '',
  updated_at timestamptz not null default now()
);

-- brand ----------------------------------------------------------------------
create table if not exists brand_profiles (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null unique references projects(id) on delete cascade,
  mission text not null default '',
  audience text not null default '',
  tone text not null default '',
  positioning text not null default '',
  competitors text not null default '',
  dont text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists brand_visuals (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null unique references projects(id) on delete cascade,
  colors text not null default '',
  fonts text not null default '',
  imagery text not null default '',
  logo_url text not null default '',
  references_text text not null default '',
  updated_at timestamptz not null default now()
);

-- Kanaele: ein Konto auf einer Plattform. Stella ist mit keiner Plattform
-- verbunden - der Status hat genau einen Wert (Spec 1).
create table if not exists channels (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  platform text not null check (platform in ('tiktok', 'instagram', 'facebook', 'youtube', 'linkedin', 'x', 'threads', 'pinterest')),
  name text not null check (length(name) between 1 and 120),
  handle text not null default '',
  url text not null default '' check (url = '' or url ~* '^https?://'),
  status text not null default 'disconnected' check (status in ('disconnected')),
  created_at timestamptz not null default now()
);
create index if not exists channels_project on channels (project_id, created_at);

create table if not exists campaigns (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  name text not null check (length(name) between 1 and 200),
  goal text not null default '',
  description text not null default '',
  status text not null default 'planned' check (status in ('planned', 'active', 'done')),
  starts_on date,
  ends_on date check (ends_on is null or starts_on is null or ends_on >= starts_on),
  -- Herkunft aus einem anderen System (z. B. "zir-topic:<uuid>" aus dem Studio),
  -- damit eine erneute Uebergabe dieselbe Kampagne findet.
  external_ref text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists campaigns_external_ref on campaigns (project_id, external_ref) where external_ref is not null;

-- Beitraege: Absicht, nicht Tatsache (Spec 4.1). target_channel = Plattform-Absicht,
-- channel_id = geplanter Kanal. Was wirklich lief, steht spaeter in post_publications.
create table if not exists posts (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  campaign_id uuid references campaigns(id) on delete set null,
  target_channel text check (target_channel is null or target_channel in ('tiktok', 'instagram', 'facebook', 'youtube', 'linkedin', 'x', 'threads', 'pinterest')),
  channel_id uuid references channels(id) on delete set null,
  title text not null default '',
  body text not null default '',
  hashtags text not null default '',
  status text not null default 'draft' check (status in ('idea', 'draft', 'review', 'approved', 'scheduled', 'published')),
  scheduled_at timestamptz,
  external_ref text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists posts_project_schedule on posts (project_id, scheduled_at);
create index if not exists posts_campaign on posts (campaign_id);
create unique index if not exists posts_external_ref on posts (project_id, external_ref) where external_ref is not null;
