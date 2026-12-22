-- Removes everything Life-Grid created in the database, so the migrations
-- (or setup-all.sql) can run again from an empty start.
--
-- PERMANENT: deletes every hospital, profile, appointment, queue token,
-- emergency and audit entry. Users in Authentication → Users are KEPT, so you
-- don't need to create them again; seed.sql links them back by email.
--
-- Run it in the SQL Editor, then setup-all.sql, then seed.sql.

begin;

-- The sign-up trigger lives on Supabase's own auth.users table.
drop trigger if exists on_auth_user_created on auth.users;

-- Views first, then tables (cascade also removes their policies, triggers and
-- Realtime publication entries).
drop view if exists public.queue_board, public.staff_directory, public.booked_slots, public.consult_averages cascade;

drop table if exists
  public.queue_board_pulse, public.rate_limits, public.sos_keys, public.sos_attempts,
  public.consult_notes, public.notifications, public.audit_log, public.queue_entries,
  public.emergency_requests, public.appointments, public.doctor_schedules,
  public.profiles, public.departments, public.hospitals
cascade;

drop type if exists
  public.user_role, public.appointment_status, public.emergency_status,
  public.severity, public.queue_status, public.queue_type
cascade;

-- Every function in the public schema, except ones that belong to an extension.
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  loop
    execute format('drop function if exists %s cascade', f.sig);
  end loop;
end $$;

commit;

notify pgrst, 'reload schema';

select 'Life-Grid removed. Now run setup-all.sql, then seed.sql.' as next_step;
