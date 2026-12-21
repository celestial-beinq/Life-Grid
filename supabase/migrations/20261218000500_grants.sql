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
-- The public queue board is the queue_board view (20261221000100_queue_board.sql);
-- visitors get no access to queue_entries itself.

-- Signed-in people: everything the app reads, filtered row by row by RLS.
grant select on
  public.hospitals, public.departments, public.doctor_schedules, public.profiles,
  public.appointments, public.emergency_requests, public.queue_entries,
  public.consult_notes, public.notifications, public.audit_log
to authenticated;
grant select on public.staff_directory, public.booked_slots, public.consult_averages to authenticated;

-- Make the change visible to the API straight away.
notify pgrst, 'reload schema';
