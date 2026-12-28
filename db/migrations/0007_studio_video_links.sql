-- Cloud-Video-Links an Clips (Google Drive, OneDrive usw.) und gemeinsamer
-- Cloud-Ordner in den Studio-Einstellungen.
--
-- Videos selbst liegen bewusst nicht in Postgres (Groesse, kein Coolify-Volume),
-- sondern als Link am jeweiligen Clip; die offene Webhook-Schnittstelle
-- (/api/admin/studio/social/publish) reicht video_url an n8n / Postiz weiter.

alter table studio_clips
  add column if not exists video_url text
  check (video_url is null or video_url = '' or video_url ~* '^https?://');

alter table studio_ai_settings
  add column if not exists cloud_folder_url text
  check (cloud_folder_url is null or cloud_folder_url = '' or cloud_folder_url ~* '^https?://');
