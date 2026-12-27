-- Life-Grid starting data: 3 hospitals with departments, and the admin account.
-- Nothing else: no sample bookings, queues, emergencies or notifications.
--
-- Who makes which account:
--   * Admin: you, once, in the Supabase dashboard (below).
--   * Doctors and hospital staff: the admin, from Users -> Add doctor or staff in the app.
--   * Patients: themselves, on the app's Create account page.
--
-- No password is stored here. Before you run this file:
--   1. Run the migrations (or setup-all.sql).
--   2. In Supabase, open Authentication -> Users -> Add user -> Create new user,
--      create admin@lifegrid.ng with a password of your own, and tick
--      "Auto Confirm User". (Use another email? Change it below first.)
--   3. Run this file in the SQL Editor.
--
-- Optional test accounts: if you also create patient@lifegrid.ng,
-- doctor@lifegrid.ng or triage@lifegrid.ng in Authentication the same way,
-- this file links them too. Skip them to make those accounts in the app instead.
--
-- WARNING: this empties every Life-Grid table first. Sign-in users in
-- Authentication are kept; anyone not listed below loses their profile.

begin;

truncate public.audit_log, public.notifications, public.consult_notes, public.queue_entries,
  public.emergency_requests, public.appointments, public.doctor_schedules, public.profiles,
  public.departments, public.hospitals, public.sos_attempts, public.rate_limits cascade;

-- Hospitals ------------------------------------------------------------------

insert into public.hospitals (id, name, address, city, lga, latitude, longitude, emergency_phone, is_intake_active, beds_total, beds_available, icu_available) values
  ('6a1f0c3e-2b4d-4e8f-9a01-000000000001', 'Rivers Crest Teaching Hospital', 'East-West Road, Alakahia', 'Port Harcourt', 'Obio-Akpor', 4.896, 6.923, '+234 803 410 2200', true, 48, 12, 3),
  ('6a1f0c3e-2b4d-4e8f-9a01-000000000002', 'Lagos Island General Hospital', '1–3 Broad Street, Lagos Island', 'Lagos', 'Lagos Island', 6.4531, 3.3958, '+234 803 510 4100', true, 54, 15, 4),
  ('6a1f0c3e-2b4d-4e8f-9a01-000000000003', 'Wuse Central Teaching Hospital', '88 Aminu Kano Crescent, Wuse II', 'Abuja', 'Abuja Municipal', 9.0778, 7.4792, '+234 803 612 9400', true, 50, 14, 3);

insert into public.departments (id, hospital_id, name, code) values
  ('6a1f0c3e-2b4d-4e8f-9a02-000000000101', '6a1f0c3e-2b4d-4e8f-9a01-000000000001', 'General Medicine', 'GEN'),
  ('6a1f0c3e-2b4d-4e8f-9a02-000000000102', '6a1f0c3e-2b4d-4e8f-9a01-000000000001', 'Paediatrics', 'PED'),
  ('6a1f0c3e-2b4d-4e8f-9a02-000000000103', '6a1f0c3e-2b4d-4e8f-9a01-000000000001', 'Cardiology', 'CAR'),
  ('6a1f0c3e-2b4d-4e8f-9a02-000000000104', '6a1f0c3e-2b4d-4e8f-9a01-000000000001', 'Obstetrics & Gynaecology', 'OBG'),
  ('6a1f0c3e-2b4d-4e8f-9a02-000000000201', '6a1f0c3e-2b4d-4e8f-9a01-000000000002', 'General Medicine', 'GEN'),
  ('6a1f0c3e-2b4d-4e8f-9a02-000000000202', '6a1f0c3e-2b4d-4e8f-9a01-000000000002', 'Paediatrics', 'PED'),
  ('6a1f0c3e-2b4d-4e8f-9a02-000000000203', '6a1f0c3e-2b4d-4e8f-9a01-000000000002', 'Radiology', 'RAD'),
  ('6a1f0c3e-2b4d-4e8f-9a02-000000000301', '6a1f0c3e-2b4d-4e8f-9a01-000000000003', 'General Medicine', 'GEN'),
  ('6a1f0c3e-2b4d-4e8f-9a02-000000000302', '6a1f0c3e-2b4d-4e8f-9a01-000000000003', 'Cardiology', 'CAR'),
  ('6a1f0c3e-2b4d-4e8f-9a02-000000000303', '6a1f0c3e-2b4d-4e8f-9a01-000000000003', 'Laboratory Services', 'LAB');

-- Accounts -------------------------------------------------------------------
-- Each email must already exist in Authentication -> Users (see step 2 above).

create temporary table seed_accounts (
  email text, first_name text, last_name text, phone text,
  role public.user_role, hospital_id uuid, department_id uuid, title text
) on commit drop;

insert into seed_accounts values
  ('admin@lifegrid.ng',   'Life-Grid', 'Admin', '+234 803 000 0001', 'system_admin', null, null, null),
  ('patient@lifegrid.ng', 'Ada',   'Okafor', '+234 803 000 1101', 'patient',        null, null, null),
  ('doctor@lifegrid.ng',  'Tunde', 'Bakare', '+234 803 000 2201', 'doctor',         '6a1f0c3e-2b4d-4e8f-9a01-000000000001', '6a1f0c3e-2b4d-4e8f-9a02-000000000101', 'Dr.'),
  ('triage@lifegrid.ng',  'Ngozi', 'Eze',    '+234 803 000 3301', 'hospital_admin', '6a1f0c3e-2b4d-4e8f-9a01-000000000001', null, null);

-- The admin is required; the other three are optional test accounts.
do $$
begin
  if not exists (
    select 1 from auth.users u join seed_accounts s on lower(u.email) = lower(s.email) where s.role = 'system_admin'
  ) then
    raise exception 'Create the admin user (admin@lifegrid.ng) in Authentication -> Users first, then run seed.sql again.';
  end if;
end $$;

insert into public.profiles (id, first_name, last_name, email, phone_number, role, account_type, hospital_id, department_id, title)
select u.id, s.first_name, s.last_name, lower(s.email), s.phone, s.role,
       case when s.role = 'patient' then 'self' end, s.hospital_id, s.department_id, s.title
from seed_accounts s
join auth.users u on lower(u.email) = lower(s.email);

-- The doctor's weekly hours (1 = Monday ... 5 = Friday).
insert into public.doctor_schedules (doctor_id, day_of_week, start_time, end_time, slot_duration_minutes)
select p.id, d, '08:00', case when d = 5 then '13:00' else '15:00' end, 20
from public.profiles p, generate_series(1, 5) as d
where p.role = 'doctor';

commit;

-- Make the new rows visible to the API straight away.
notify pgrst, 'reload schema';

select (select count(*) from public.hospitals) as hospitals,
       (select count(*) from public.departments) as departments,
       (select count(*) from public.profiles) as accounts,
       (select count(*) from public.doctor_schedules) as schedule_days;
