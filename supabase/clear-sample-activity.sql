-- Clear the sample activity loaded by seed.sql, so every dashboard starts empty.
-- Run it in the Supabase SQL Editor. It is permanent: there is no undo.
--
-- Removes:
--   * every appointment, queue token, emergency request (including SOS alerts),
--     consult note, notification and audit-log entry, plus the SOS and
--     rate-limit counters. This includes anything real users created, so run
--     it before the app goes into real use;
--   * the 12 sample patients (emails ending in @example.ng) and their logins;
--   * every SOS guest caller record (made by the public SOS button).
--
-- Keeps:
--   * hospitals, departments, bed counts and doctor schedules;
--   * doctors, hospital admins and system admins, and their logins;
--   * the four demo sign-in accounts on the login page (patient@, doctor@,
--     triage@ and admin@lifegrid.ng), and anyone who registered for real.

begin;

-- Activity. TRUNCATE, because the audit log refuses row-by-row deletes by design.
truncate public.consult_notes, public.queue_entries, public.emergency_requests, public.appointments,
  public.notifications, public.audit_log, public.sos_keys, public.sos_attempts, public.rate_limits;

-- Sample patients and SOS guests. Guests have no login; sample patients do.
create temporary table lifegrid_cleared on commit drop as
  select id from public.profiles
  where role = 'patient' and (is_guest or lower(email) like '%@example.ng');

delete from public.profiles where id in (select id from lifegrid_cleared);
delete from auth.users where id in (select id from lifegrid_cleared); -- identities go with them

commit;

-- What's left (every activity count should be 0).
select
  (select count(*) from public.hospitals) as hospitals,
  (select count(*) from public.departments) as departments,
  (select count(*) from public.profiles where role <> 'patient') as staff_accounts,
  (select count(*) from public.profiles where role = 'patient') as patient_accounts,
  (select count(*) from public.appointments) as appointments,
  (select count(*) from public.queue_entries) as queue_tokens,
  (select count(*) from public.emergency_requests) as emergencies,
  (select count(*) from public.notifications) as notifications,
  (select count(*) from public.audit_log) as audit_entries;
