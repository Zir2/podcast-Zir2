/*
  # Studio: id-Spalte fuer studio_approvals

  Das Backup unter /admin/backup (src/lib/backupService.ts) liest jede Tabelle
  seitenweise sortiert nach `id` und fasst die Zeilen ueber `id` zusammen.
  studio_approvals hatte nur den zusammengesetzten Schluessel
  (topic_id, member_id) und waere damit im Backup abgebrochen.

  Der Primaerschluessel bleibt unveraendert; die neue Spalte ist nur eindeutig.
  Gefahrlos mehrfach ausfuehrbar.
*/
ALTER TABLE studio_approvals
  ADD COLUMN IF NOT EXISTS id uuid NOT NULL DEFAULT gen_random_uuid();

CREATE UNIQUE INDEX IF NOT EXISTS studio_approvals_id_key ON studio_approvals (id);
