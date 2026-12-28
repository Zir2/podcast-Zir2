-- Protokoll der Einwilligungen: wer hat wann den Status eines Gasts geaendert
-- (offen / angefragt / erteilt / widerrufen) oder ein Formular hochgeladen.
-- Schreibt ein Trigger, nicht der Browser: Das Protokoll laesst sich ueber die
-- API nur lesen. Wer es war, kommt aus app.user_email (setzt die API pro Anfrage).

create table studio_guest_consent_log (
  id bigserial primary key,
  guest_id uuid not null references studio_guests (id) on delete cascade,
  action text not null check (action in ('status', 'formular', 'formular_entfernt')),
  old_status text,
  new_status text,
  changed_by_email text,
  changed_at timestamptz not null default now()
);

create index studio_guest_consent_log_guest_idx on studio_guest_consent_log (guest_id, changed_at);

create function studio_log_guest_consent() returns trigger
language plpgsql
set search_path = public
as $$
declare
  actor text := nullif(current_setting('app.user_email', true), '');
begin
  -- Beim Einspielen eines Backups kommt das Protokoll aus der Datei
  if current_setting('app.skip_history', true) = 'on' then return new; end if;

  if tg_op = 'INSERT' then
    insert into studio_guest_consent_log (guest_id, action, new_status, changed_by_email)
    values (new.id, 'status', new.consent_status, actor);
    return new;
  end if;

  if new.consent_status is distinct from old.consent_status then
    insert into studio_guest_consent_log (guest_id, action, old_status, new_status, changed_by_email)
    values (new.id, 'status', old.consent_status, new.consent_status, actor);
  end if;
  if new.consent_file_path is distinct from old.consent_file_path then
    insert into studio_guest_consent_log (guest_id, action, changed_by_email)
    values (new.id, case when new.consent_file_path is null then 'formular_entfernt' else 'formular' end, actor);
  end if;
  return new;
end;
$$;

create trigger studio_guests_consent_log
  after insert or update on studio_guests
  for each row execute function studio_log_guest_consent();
