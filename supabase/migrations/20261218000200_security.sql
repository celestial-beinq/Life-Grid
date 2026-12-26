-- Row Level Security. Mirrors src/app/core/services/policy.ts:
--   * everyone may read the hospital directory and today's queue board;
--   * patients read their own records; staff read their own facility's;
--   * nobody writes tables directly: every change goes through a function in
--     20261218000300_functions.sql, which re-checks the rules inside one transaction.
--
-- Safe to run more than once. If you run it again, run 20261221000100_queue_board.sql
-- after it, since that file removes the public queue policy this one adds.

-- ---------------------------------------------------------------------------
-- Who is asking (security definer so policies can read profiles without recursion)
-- ---------------------------------------------------------------------------
create or replace function public.my_role() returns public.user_role
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid() and not is_guest and is_active
$$;

create or replace function public.my_hospital() returns uuid
language sql stable security definer set search_path = public as $$
  select hospital_id from public.profiles where id = auth.uid() and not is_guest and is_active
$$;

create or replace function public.is_sysadmin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.my_role() = 'system_admin', false)
$$;

-- Hospital admin of this facility, or a system admin (facilityManager in policy.ts).
create or replace function public.manages(h uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_sysadmin() or (public.my_role() = 'hospital_admin' and public.my_hospital() = h)
$$;

-- Any staff member (doctor or admin) at this facility, or a system admin.
create or replace function public.staff_of(h uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_sysadmin() or (public.my_role() in ('doctor', 'hospital_admin') and public.my_hospital() = h)
$$;

-- Staff may see a patient's profile once that patient has business at their facility.
create or replace function public.patient_visible_to_staff(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.my_role() in ('doctor', 'hospital_admin') and (
       exists (select 1 from public.appointments a where a.patient_id = p and a.hospital_id = public.my_hospital())
    or exists (select 1 from public.emergency_requests e where e.patient_id = p and e.hospital_id = public.my_hospital())
    or exists (select 1 from public.queue_entries q where q.patient_id = p and q.hospital_id = public.my_hospital())
  )
$$;

-- ---------------------------------------------------------------------------
-- RLS on, writes off
-- ---------------------------------------------------------------------------
alter table public.hospitals enable row level security;
alter table public.departments enable row level security;
alter table public.profiles enable row level security;
alter table public.doctor_schedules enable row level security;
alter table public.appointments enable row level security;
alter table public.emergency_requests enable row level security;
alter table public.queue_entries enable row level security;
alter table public.consult_notes enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_log enable row level security;
alter table public.sos_attempts enable row level security;

revoke insert, update, delete, truncate on all tables in schema public from anon, authenticated;
revoke all on public.sos_attempts from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Read policies
-- ---------------------------------------------------------------------------
drop policy if exists "directory is public" on public.hospitals;
create policy "directory is public" on public.hospitals for select using (true);
drop policy if exists "departments are public" on public.departments;
create policy "departments are public" on public.departments for select using (true);
drop policy if exists "schedules are public" on public.doctor_schedules;
create policy "schedules are public" on public.doctor_schedules for select using (true);

drop policy if exists "read own profile" on public.profiles;
create policy "read own profile" on public.profiles for select to authenticated
  using (id = auth.uid());
drop policy if exists "staff read colleagues" on public.profiles;
create policy "staff read colleagues" on public.profiles for select to authenticated
  using (hospital_id is not null and public.staff_of(hospital_id));
drop policy if exists "staff read their patients" on public.profiles;
create policy "staff read their patients" on public.profiles for select to authenticated
  using (role = 'patient' and public.patient_visible_to_staff(id));
drop policy if exists "system admin reads all profiles" on public.profiles;
create policy "system admin reads all profiles" on public.profiles for select to authenticated
  using (public.is_sysadmin());

drop policy if exists "patient reads own appointments" on public.appointments;
create policy "patient reads own appointments" on public.appointments for select to authenticated
  using (patient_id = auth.uid());
drop policy if exists "staff read facility appointments" on public.appointments;
create policy "staff read facility appointments" on public.appointments for select to authenticated
  using (public.staff_of(hospital_id));

drop policy if exists "patient reads own emergencies" on public.emergency_requests;
create policy "patient reads own emergencies" on public.emergency_requests for select to authenticated
  using (patient_id = auth.uid());
drop policy if exists "staff read facility emergencies" on public.emergency_requests;
create policy "staff read facility emergencies" on public.emergency_requests for select to authenticated
  using (public.staff_of(hospital_id));

-- Today's board is public (token, status, doctor, times: no names, no notes).
drop policy if exists "today's queue is public" on public.queue_entries;
create policy "today's queue is public" on public.queue_entries for select
  using (queue_date = public.today_ng());
drop policy if exists "patient reads own queue history" on public.queue_entries;
create policy "patient reads own queue history" on public.queue_entries for select to authenticated
  using (patient_id = auth.uid());
drop policy if exists "staff read facility queue history" on public.queue_entries;
create policy "staff read facility queue history" on public.queue_entries for select to authenticated
  using (public.staff_of(hospital_id));

drop policy if exists "notes: patient, doctor and facility staff" on public.consult_notes;
create policy "notes: patient, doctor and facility staff" on public.consult_notes for select to authenticated
  using (exists (
    select 1 from public.queue_entries q
    where q.id = queue_entry_id and (q.patient_id = auth.uid() or public.staff_of(q.hospital_id))
  ));

drop policy if exists "read own notifications" on public.notifications;
create policy "read own notifications" on public.notifications for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "system admin reads audit log" on public.audit_log;
create policy "system admin reads audit log" on public.audit_log for select to authenticated
  using (public.is_sysadmin());

-- ---------------------------------------------------------------------------
-- Public views (run as the view owner, so they expose only the listed columns)
-- ---------------------------------------------------------------------------
-- Doctor directory for the public Doctors page and booking: no email or phone.
create or replace view public.staff_directory as
  select id, first_name, last_name, title, role, hospital_id, department_id, created_at
  from public.profiles
  where role = 'doctor' and is_active;

-- Which slots are already taken, without saying by whom (booking page).
create or replace view public.booked_slots as
  select doctor_id, appointment_date, appointment_time
  from public.appointments
  where status <> 'cancelled' and appointment_date >= public.today_ng();

-- Average consult length per doctor, for wait estimates on the public board.
create or replace view public.consult_averages as
  select doctor_id,
         greatest(5, round(avg(extract(epoch from completed_at - started_at) / 60)))::int as avg_minutes,
         count(*)::int as sample
  from (
    select doctor_id, started_at, completed_at,
           row_number() over (partition by doctor_id order by completed_at desc) as rn
    from public.queue_entries
    where status = 'completed' and started_at is not null and completed_at is not null
  ) recent
  where rn <= 40
  group by doctor_id;

grant select on public.staff_directory, public.booked_slots, public.consult_averages to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Realtime: push row changes to subscribed clients (RLS still applies)
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['hospitals', 'departments', 'doctor_schedules', 'appointments',
                           'emergency_requests', 'queue_entries', 'notifications', 'profiles'] loop
    if not exists (select 1 from pg_publication_tables
                   where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
