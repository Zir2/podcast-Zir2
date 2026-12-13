-- Einmalig im Supabase SQL-Editor ausführen, mit euren echten Login-E-Mails.
-- Beide Adressen müssen auch in admin_users stehen, sonst greift is_admin() nicht.
INSERT INTO studio_members (email, name) VALUES
  ('patrick@example.com', 'Patrick'),
  ('tobias@example.com',  'Tobias')
ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name;
