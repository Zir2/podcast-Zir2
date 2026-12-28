-- Stella, Etappe 3: Mediathek (nur Links), Captions, Medien am Beitrag, Posting-Log.
-- Abweichung von der Spec (bewusst, clarifications.md): keine Dateien, kein sha256,
-- Laenge/Format werden eingetragen statt aus der Datei gelesen.

-- Medien ------------------------------------------------------------------------
-- Konzeptweit (gilt fuer alle Varianten eines Konzepts): title, tags, campaign_id.
-- Variante = Konzept (creative) x Laenge x Sprache innerhalb einer Kampagne.
create table if not exists assets (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  -- Zuordnung, kein Besitz (Spec 4.3). Eine Kampagne mit Medien laesst sich
  -- ohnehin nicht loeschen (API-Pruefung); fuer Varianten haelt zusaetzlich
  -- assets_variant_complete dagegen.
  campaign_id uuid references campaigns(id) on delete set null,
  title text not null default '' check (length(title) <= 300),
  tags text[] not null default '{}',
  url text not null check (url ~* '^https?://' and length(url) <= 2000),
  thumb_url text check (thumb_url is null or (thumb_url ~* '^https?://' and length(thumb_url) <= 2000)),
  source text not null default 'manual_upload' check (source in ('manual_upload', 'auto_generated', 'external_render')),
  creative text check (creative is null or creative ~ '^[a-z0-9][a-z0-9-]{0,79}$'),
  length_s integer check (length_s is null or length_s between 1 and 36000),
  locale text check (locale is null or locale ~ '^[a-z]{2,3}(-[A-Z]{2})?$'),
  format text not null default '' check (length(format) <= 40),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Ist es eine Variante, traegt sie jede Achse. Sonst waere der Index voller
  -- Loecher (NULL kollidiert in Postgres mit nichts) und ein erneutes
  -- Hochladen wuerde still verdoppeln.
  constraint assets_variant_complete check (
    creative is null or (campaign_id is not null and length_s is not null and locale is not null)
  )
);
create unique index if not exists assets_variant
  on assets (project_id, campaign_id, creative, length_s, locale) where creative is not null;
create index if not exists assets_project on assets (project_id, created_at desc);
create index if not exists assets_campaign on assets (campaign_id);

-- Caption gehoert zum Medium (1:1), nicht zum Beitrag.
create table if not exists captions (
  asset_id uuid primary key references assets(id) on delete cascade,
  text text not null default '' check (length(text) <= 20000),
  hashtags text not null default '' check (length(hashtags) <= 2000),
  updated_at timestamptz not null default now()
);

-- Medien am Beitrag. caption ist eine Kopie der Medien-Caption beim Anhaengen
-- (Startwert, keine geteilte Referenz).
create table if not exists post_assets (
  post_id uuid not null references posts(id) on delete cascade,
  asset_id uuid not null references assets(id) on delete cascade,
  caption text not null default '' check (length(caption) <= 22000),
  position integer not null default 0,
  created_at timestamptz not null default now(),
  primary key (post_id, asset_id)
);
create index if not exists post_assets_asset on post_assets (asset_id);

-- Posting-Log: was wirklich passiert ist (Spec 4.1). published_at bewusst ohne
-- Default - ein Datum, das sich selbst setzt, behauptet einen Moment, den
-- niemand geprueft hat. Je Beitrag und Kanal hoechstens ein Eintrag.
create table if not exists post_publications (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references posts(id) on delete cascade,
  channel_id uuid not null references channels(id) on delete cascade,
  published_at timestamptz not null,
  url text not null default '' check (url = '' or (url ~* '^https?://' and length(url) <= 2000)),
  note text not null default '' check (length(note) <= 2000),
  created_at timestamptz not null default now(),
  unique (post_id, channel_id)
);
create index if not exists post_publications_channel on post_publications (channel_id, published_at);
create index if not exists post_publications_time on post_publications (published_at);
