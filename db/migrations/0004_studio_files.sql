-- Studio-Dateien (unterschriebene Einwilligungen von Gaesten) in der Datenbank
--
-- Als Dateien im Container haetten sie in Coolify
-- ein eigenes Volume gebraucht, sonst waeren sie nach jedem Deploy weg. In der
-- Datenbank haengen sie an der Folge (topic_id) und am Gast und sind in den
-- Postgres-Backups von Coolify automatisch mit drin.
--
-- Bewusst NICHT im JSON-Backup unter /admin/backup (shared/backupTables.ts):
-- Die Datei wuerde sehr gross und enthielte unterschriebene Formulare.

create table studio_files (
  id uuid primary key default gen_random_uuid(),
  bucket text not null check (bucket in ('studio-einwilligungen')),
  path text not null check (length(path) between 1 and 400),
  -- Bewusst ohne Fremdschluessel: Beim Einspielen eines Backups werden
  -- Themen und Gaeste geleert und mit denselben IDs neu angelegt. Mit
  -- Fremdschluessel wuerde das scheitern (oder die Formulare loeschen).
  -- Loescht man einen Gast, raeumt die API seine Dateien mit ab.
  topic_id uuid,
  guest_id uuid,
  content_type text not null check (content_type in ('application/pdf', 'image/jpeg', 'image/png')),
  size_bytes integer not null check (size_bytes between 1 and 10485760),
  data bytea not null,
  created_by_email text default nullif(current_setting('app.user_email', true), ''),
  created_at timestamptz not null default now(),
  unique (bucket, path)
);

create index studio_files_topic_idx on studio_files (topic_id);
create index studio_files_guest_idx on studio_files (guest_id);
