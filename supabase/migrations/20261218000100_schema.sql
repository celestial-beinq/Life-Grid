-- Life-Grid schema (Chapter 3 data dictionary, 3.6.2).
-- Field names match src/app/core/models.ts so the Angular models map 1:1.
-- Safe to run more than once: anything that already exists is left as it is.

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------
do $$ begin create type public.user_role as enum ('patient', 'doctor', 'hospital_admin', 'system_admin'); exception when duplicate_object then null; end $$;
do $$ begin create type public.appointment_status as enum ('scheduled', 'confirmed', 'cancelled', 'completed', 'no_show'); exception when duplicate_object then null; end $$;
do $$ begin create type public.emergency_status as enum ('pending', 'accepted', 'declined', 'cancelled'); exception when duplicate_object then null; end $$;
do $$ begin create type public.severity as enum ('critical', 'urgent', 'standard'); exception when duplicate_object then null; end $$;
do $$ begin create type public.queue_status as enum ('waiting', 'called', 'in_consultation', 'completed', 'no_show'); exception when duplicate_object then null; end $$;
do $$ begin create type public.queue_type as enum ('regular', 'emergency'); exception when duplicate_object then null; end $$;

-- "Today" is a hospital day in Nigeria, whatever the server's time zone.
create or replace function public.today_ng() returns date
language sql stable as $$ select (now() at time zone 'Africa/Lagos')::date $$;

create or replace function public.minutes_now_ng() returns int
language sql stable as $$
  select extract(hour from now() at time zone 'Africa/Lagos')::int * 60
       + extract(minute from now() at time zone 'Africa/Lagos')::int
$$;

-- Comparable phone number: digits only, +234 -> 0 (same as phoneKey() in auth.service.ts).
create or replace function public.phone_key(p text) returns text
language sql immutable as $$ select regexp_replace(regexp_replace(coalesce(p, ''), '\D', '', 'g'), '^234', '0') $$;

-- "14:30" -> 870
create or replace function public.hhmm_minutes(t text) returns int
language sql immutable as $$ select split_part(t, ':', 1)::int * 60 + split_part(t, ':', 2)::int $$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table if not exists public.hospitals (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  address text not null check (char_length(btrim(address)) between 1 and 200),
  city text not null check (char_length(btrim(city)) between 1 and 60),
  -- Local government area (20261227000100_hospital_lga.sql).
  lga text,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  emergency_phone text not null check (emergency_phone ~ '^\+?[0-9\s-]{7,16}$'),
  is_intake_active boolean not null default true,
  beds_total int not null default 0 check (beds_total between 0 and 5000),
  beds_available int not null default 0 check (beds_available >= 0),
  icu_available int not null default 0 check (icu_available >= 0),
  created_at timestamptz not null default now(),
  constraint beds_within_total check (beds_available <= beds_total and icu_available <= beds_total)
);
create unique index if not exists hospitals_name_key on public.hospitals (lower(btrim(name)));

create table if not exists public.departments (
  id uuid primary key default gen_random_uuid(),
  hospital_id uuid not null references public.hospitals (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  code text not null check (code ~ '^[A-Z0-9]{1,5}$'),
  created_at timestamptz not null default now(),
  unique (hospital_id, code)
);
create unique index if not exists departments_name_key on public.departments (hospital_id, lower(name));

-- One row per person. For real accounts id = auth.users.id (made by a trigger
-- on sign-up). SOS guests have no auth user: they can't sign in.
create table if not exists public.profiles (
  id uuid primary key default gen_random_uuid(),
  first_name text not null check (char_length(first_name) between 1 and 60),
  last_name text not null check (char_length(last_name) between 1 and 60),
  email text not null default '' check (char_length(email) <= 254),
  phone_number text not null check (phone_number ~ '^\+?[0-9\s-]{7,16}$'),
  phone_key text generated always as (public.phone_key(phone_number)) stored,
  role public.user_role not null default 'patient',
  account_type text check (account_type in ('self', 'caregiver')),
  hospital_id uuid references public.hospitals (id) on delete set null,
  department_id uuid references public.departments (id) on delete set null,
  title text check (char_length(title) <= 20),
  is_guest boolean not null default false,
  -- False once an admin switches the account off (20261226000100_admin_hardening.sql).
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint staff_have_hospital check (role in ('patient', 'system_admin') or hospital_id is not null),
  constraint guests_are_patients check (not is_guest or role = 'patient')
);
create unique index if not exists profiles_email_key on public.profiles (lower(email)) where email <> '';
-- A phone belongs to one real account; SOS guest records never block it.
create unique index if not exists profiles_phone_account_key on public.profiles (phone_key) where not is_guest;
create unique index if not exists profiles_phone_guest_key on public.profiles (phone_key) where is_guest;
create index if not exists profiles_hospital_idx on public.profiles (hospital_id);
-- Databases made before these columns existed.
alter table public.hospitals add column if not exists lga text;
alter table public.profiles add column if not exists is_active boolean not null default true;

create table if not exists public.doctor_schedules (
  id uuid primary key default gen_random_uuid(),
  doctor_id uuid not null references public.profiles (id) on delete cascade,
  day_of_week int not null check (day_of_week between 0 and 6), -- 0 = Sunday
  start_time text not null check (start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  end_time text not null check (end_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  slot_duration_minutes int not null check (slot_duration_minutes between 5 and 120),
  unique (doctor_id, day_of_week),
  constraint schedule_fits_a_slot check (public.hhmm_minutes(end_time) - public.hhmm_minutes(start_time) >= slot_duration_minutes)
);

create table if not exists public.appointments (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.profiles (id) on delete cascade,
  hospital_id uuid not null references public.hospitals (id),
  department_id uuid not null references public.departments (id),
  doctor_id uuid not null references public.profiles (id),
  appointment_date date not null,
  appointment_time text not null check (appointment_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  status public.appointment_status not null default 'confirmed',
  booking_reference text not null unique,
  reason text not null default '' check (char_length(reason) <= 500),
  created_at timestamptz not null default now()
);
-- FR-03: a doctor's slot can be held by one live booking only, even under a race.
create unique index if not exists appointments_one_per_slot on public.appointments (doctor_id, appointment_date, appointment_time)
  where status <> 'cancelled';
create index if not exists appointments_patient_idx on public.appointments (patient_id, appointment_date);
create index if not exists appointments_hospital_idx on public.appointments (hospital_id, appointment_date);

create table if not exists public.emergency_requests (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  patient_id uuid not null references public.profiles (id) on delete cascade,
  hospital_id uuid not null references public.hospitals (id),
  triage_category text not null check (triage_category in ('cardiac', 'breathing', 'trauma', 'stroke', 'obstetric', 'paediatric', 'poisoning', 'other')),
  severity public.severity not null,
  symptoms text not null check (char_length(symptoms) between 10 and 1000),
  patient_lat double precision not null check (patient_lat between -90 and 90),
  patient_lng double precision not null check (patient_lng between -180 and 180),
  status public.emergency_status not null default 'pending',
  refusal_reason text check (char_length(refusal_reason) <= 300),
  token_code text,
  referred_from_id uuid unique references public.emergency_requests (id), -- one re-route per decline
  via_sos boolean not null default false,
  on_behalf boolean not null default false,
  caller_landmark text check (char_length(caller_landmark) <= 160),
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
-- One open request per person at a time.
create unique index if not exists emergency_one_pending on public.emergency_requests (patient_id) where status = 'pending';
create index if not exists emergency_hospital_idx on public.emergency_requests (hospital_id, created_at desc);

create table if not exists public.queue_entries (
  id uuid primary key default gen_random_uuid(),
  hospital_id uuid not null references public.hospitals (id),
  department_id uuid references public.departments (id),
  doctor_id uuid references public.profiles (id),
  appointment_id uuid unique references public.appointments (id),
  emergency_id uuid unique references public.emergency_requests (id),
  patient_id uuid not null references public.profiles (id) on delete cascade,
  token_code text not null,
  queue_type public.queue_type not null,
  token_number int not null check (token_number > 0),
  sort_key int,
  queue_date date not null default public.today_ng(),
  status public.queue_status not null default 'waiting',
  call_count int not null default 0,
  checked_in_at timestamptz not null default now(),
  called_at timestamptz,
  started_at timestamptz,
  completed_at timestamptz,
  unique (hospital_id, queue_date, queue_type, token_number)
);
create index if not exists queue_day_idx on public.queue_entries (hospital_id, queue_date, status);
create index if not exists queue_doctor_idx on public.queue_entries (doctor_id, status);

-- Consultation notes are clinical, so they live apart from the public queue board.
create table if not exists public.consult_notes (
  queue_entry_id uuid primary key references public.queue_entries (id) on delete cascade,
  notes text not null check (char_length(notes) <= 2000),
  updated_at timestamptz not null default now()
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text not null,
  body text not null,
  channels text[] not null default array['in_app', 'sms'],
  read boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);

create table if not exists public.audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles (id) on delete set null,
  action text not null,
  entity text not null check (entity in ('appointment', 'emergency', 'queue', 'hospital', 'profile', 'system')),
  entity_id text not null,
  detail text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists audit_created_idx on public.audit_log (created_at desc);

-- Throttle for the public SOS button (no account, so limit by phone).
create table if not exists public.sos_attempts (
  phone_key text not null,
  created_at timestamptz not null default now()
);
create index if not exists sos_attempts_idx on public.sos_attempts (phone_key, created_at);
