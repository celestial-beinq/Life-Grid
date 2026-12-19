-- Explicit read grants for the API roles.
--
-- Newer Supabase projects no longer grant anon/authenticated access to new
-- tables automatically, so every table the app reads is granted here on
-- purpose. Row Level Security (20261218000200_security.sql) still decides
-- which rows each person sees; writes stay with the security-definer
-- functions, so no insert/update/delete is granted.
--
-- Safe to run more than once.

-- Signed-out visitors: the hospital directory and the public queue board.
grant select on public.hospitals, public.departments, public.doctor_schedules to anon;
grant select on public.staff_directory, public.booked_slots, public.consult_averages to anon;
-- queue_entries: board columns only (granted in 20261218000400_hardening.sql); re-stated here.
grant select (id, hospital_id, department_id, doctor_id, token_code, queue_type, token_number, sort_key,
              queue_date, status, call_count, checked_in_at, called_at, started_at, completed_at)
  on public.queue_entries to anon;

-- Signed-in people: everything the app reads, filtered row by row by RLS.
grant select on
  public.hospitals, public.departments, public.doctor_schedules, public.profiles,
  public.appointments, public.emergency_requests, public.queue_entries,
  public.consult_notes, public.notifications, public.audit_log
to authenticated;
grant select on public.staff_directory, public.booked_slots, public.consult_averages to authenticated;

-- Make the change visible to the API straight away.
notify pgrst, 'reload schema';
