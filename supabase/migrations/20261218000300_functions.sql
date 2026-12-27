-- Every write in Life-Grid goes through one of these functions (called from the
-- app with supabase.rpc). Each runs in a single transaction, re-checks who is
-- asking, and keeps the same rules and messages as the Angular services, so a
-- rule can't be skipped by calling the API directly.
--
-- Errors: message = text shown to the user; hint = machine code for the app
-- ('not_allowed', 'slot_taken', 'duplicate_sos', 'invalid').

-- ---------------------------------------------------------------------------
-- Small helpers (not callable from the API; see grants at the end)
-- ---------------------------------------------------------------------------
create or replace function public.fail(msg text, code text default 'invalid') returns void
language plpgsql as $$
begin
  raise exception using message = msg, hint = code, errcode = 'P0001';
end $$;

create or replace function public.not_allowed(msg text default null) returns void
language plpgsql as $$
begin
  perform public.fail(coalesce(msg, 'You don’t have access to do that. Sign in with the right account and try again.'), 'not_allowed');
end $$;

-- The signed-in person, optionally limited to some roles (actorIn in policy.ts).
create or replace function public.require_actor(roles public.user_role[] default null) returns public.profiles
language plpgsql stable security definer set search_path = public as $$
declare me public.profiles;
begin
  select * into me from public.profiles where id = auth.uid() and not is_guest;
  if found and not me.is_active then
    perform public.not_allowed('This account has been switched off. Contact your administrator.');
  end if;
  if not found or (roles is not null and not (me.role = any (roles))) then perform public.not_allowed(); end if;
  return me;
end $$;

-- Hospital admin of this facility, or a system admin (facilityManager).
create or replace function public.require_manager(h uuid) returns public.profiles
language plpgsql stable security definer set search_path = public as $$
declare me public.profiles;
begin
  me := public.require_actor(array['hospital_admin', 'system_admin']::public.user_role[]);
  if me.role = 'hospital_admin' and me.hospital_id is distinct from h then perform public.not_allowed(); end if;
  return me;
end $$;

create or replace function public.full_name(p uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select concat_ws(' ', title, first_name, last_name) from public.profiles where id = p), 'the doctor')
$$;

-- "14:30" -> "2:30 PM"
create or replace function public.pretty_time(t text) returns text
language sql immutable as $$
  select (case when split_part(t, ':', 1)::int % 12 = 0 then 12 else split_part(t, ':', 1)::int % 12 end)::text
         || ':' || split_part(t, ':', 2)
         || case when split_part(t, ':', 1)::int >= 12 then ' PM' else ' AM' end
$$;

-- In-app inbox row. SMS/email fan-out is done by the `notify` Edge Function,
-- triggered by a database webhook on INSERT into notifications.
create or replace function public.push_notification(uid uuid, title text, body text, channels text[] default array['in_app', 'sms'])
returns void language sql security definer set search_path = public as $$
  insert into public.notifications (user_id, title, body, channels) values (uid, title, body, channels)
$$;

create or replace function public.log_audit(actor uuid, action text, entity text, entity_id text, detail text default '')
returns void language sql security definer set search_path = public as $$
  insert into public.audit_log (actor_id, action, entity, entity_id, detail) values (actor, action, entity, entity_id, coalesce(detail, ''))
$$;

-- ---------------------------------------------------------------------------
-- Accounts
-- ---------------------------------------------------------------------------
-- New Supabase Auth user -> patient profile. Role is always patient here;
-- staff accounts are promoted by a system admin.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  -- Seeded staff already have a profile (checks run before ON CONFLICT, so skip early).
  if exists (select 1 from public.profiles where id = new.id) then return new; end if;
  -- Users added in the Supabase dashboard carry no sign-up details (name, phone).
  -- Leave them without a profile so creating them doesn't fail; seed.sql gives
  -- the staff accounts their profile and role. The app's register form always
  -- sends these details.
  if btrim(coalesce(m ->> 'first_name', '')) = '' or btrim(coalesce(m ->> 'phone_number', '')) = '' then
    return new;
  end if;
  insert into public.profiles (id, first_name, last_name, email, phone_number, role, account_type)
  values (
    new.id,
    left(btrim(coalesce(m ->> 'first_name', '')), 60),
    left(btrim(coalesce(m ->> 'last_name', '')), 60),
    lower(coalesce(new.email, '')),
    btrim(coalesce(m ->> 'phone_number', '')),
    'patient',
    case when m ->> 'account_type' = 'caregiver' then 'caregiver' else 'self' end
  )
  on conflict (id) do nothing;
  -- Seeded staff already have a profile, so only real sign-ups are logged.
  if found then
    perform public.log_audit(new.id, 'Registered account', 'profile', new.id::text, lower(coalesce(new.email, '')));
  end if;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Register form: is this phone free for a new account?
create or replace function public.phone_available(p_phone text) returns boolean
language sql stable security definer set search_path = public as $$
  select not exists (select 1 from public.profiles where not is_guest and phone_key = public.phone_key(p_phone))
$$;

create or replace function public.update_my_profile(p_first_name text default null, p_last_name text default null, p_phone_number text default null)
returns public.profiles language plpgsql security definer set search_path = public as $$
declare me public.profiles;
begin
  me := public.require_actor();
  if p_first_name is not null then
    p_first_name := btrim(p_first_name);
    if p_first_name = '' then perform public.fail('Enter your first name.'); end if;
    if char_length(p_first_name) > 60 then perform public.fail('Keep each name under 60 characters.'); end if;
  end if;
  if p_last_name is not null then
    p_last_name := btrim(p_last_name);
    if p_last_name = '' then perform public.fail('Enter your last name.'); end if;
    if char_length(p_last_name) > 60 then perform public.fail('Keep each name under 60 characters.'); end if;
  end if;
  if p_phone_number is not null then
    p_phone_number := btrim(p_phone_number);
    if p_phone_number !~ '^\+?[0-9\s-]{10,16}$' then perform public.fail('Enter a valid phone number, like 0803 123 4567.'); end if;
    if exists (select 1 from public.profiles where id <> me.id and not is_guest and phone_key = public.phone_key(p_phone_number)) then
      perform public.fail('That phone number belongs to another account.');
    end if;
  end if;
  update public.profiles set
    first_name = coalesce(p_first_name, first_name),
    last_name = coalesce(p_last_name, last_name),
    phone_number = coalesce(p_phone_number, phone_number)
  where id = me.id
  returning * into me;
  return me;
end $$;

create or replace function public.mark_notifications_read() returns void
language sql security definer set search_path = public as $$
  update public.notifications set read = true where user_id = auth.uid() and not read
$$;

-- ---------------------------------------------------------------------------
-- Hospitals, departments, schedules
-- ---------------------------------------------------------------------------
create or replace function public.set_intake(p_hospital uuid, p_active boolean) returns public.hospitals
language plpgsql security definer set search_path = public as $$
declare me public.profiles; h public.hospitals;
begin
  me := public.require_manager(p_hospital);
  update public.hospitals set is_intake_active = p_active where id = p_hospital returning * into h;
  if not found then perform public.fail('This hospital is no longer listed.'); end if;
  perform public.log_audit(me.id, case when p_active then 'Resumed emergency intake' else 'Paused emergency intake' end, 'hospital', h.id::text, h.name);
  return h;
end $$;

create or replace function public.update_capacity(
  p_hospital uuid, p_beds_total int default null, p_beds_available int default null,
  p_icu_available int default null, p_emergency_phone text default null
) returns public.hospitals
language plpgsql security definer set search_path = public as $$
declare me public.profiles; h public.hospitals;
begin
  me := public.require_manager(p_hospital);
  select * into h from public.hospitals where id = p_hospital for update;
  if not found then perform public.fail('This hospital is no longer listed.'); end if;
  if p_emergency_phone is not null then
    p_emergency_phone := btrim(p_emergency_phone);
    if p_emergency_phone !~ '^\+?[0-9\s-]{7,16}$' then perform public.fail('Enter a valid emergency phone number.'); end if;
  end if;
  h.beds_total := least(5000, greatest(0, coalesce(p_beds_total, h.beds_total)));
  h.beds_available := least(h.beds_total, greatest(0, coalesce(p_beds_available, h.beds_available)));
  h.icu_available := least(h.beds_total, greatest(0, coalesce(p_icu_available, h.icu_available)));
  update public.hospitals set
    beds_total = h.beds_total, beds_available = h.beds_available, icu_available = h.icu_available,
    emergency_phone = coalesce(p_emergency_phone, emergency_phone)
  where id = p_hospital returning * into h;
  perform public.log_audit(me.id, 'Updated capacity', 'hospital', h.id::text, format('%s beds, %s ICU', h.beds_available, h.icu_available));
  return h;
end $$;

-- The LGAs each city's hospitals can be in. The app shows the same list
-- (src/app/core/lga.ts): change both together.
create or replace function public.lga_ok(p_city text, p_lga text) returns boolean
language sql immutable as $$
  select coalesce(btrim(p_lga) = any (case lower(btrim(coalesce(p_city, '')))
    when 'lagos' then array['Agege', 'Ajeromi-Ifelodun', 'Alimosho', 'Amuwo-Odofin', 'Apapa', 'Badagry', 'Epe', 'Eti-Osa',
      'Ibeju-Lekki', 'Ifako-Ijaiye', 'Ikeja', 'Ikorodu', 'Kosofe', 'Lagos Island', 'Lagos Mainland', 'Mushin', 'Ojo',
      'Oshodi-Isolo', 'Shomolu', 'Surulere']
    when 'abuja' then array['Abaji', 'Abuja Municipal', 'Bwari', 'Gwagwalada', 'Kuje', 'Kwali']
    when 'port harcourt' then array['Eleme', 'Emohua', 'Etche', 'Ikwerre', 'Obio-Akpor', 'Ogu-Bolo', 'Okrika', 'Oyigbo', 'Port Harcourt']
    when 'ogun' then array['Abeokuta North', 'Abeokuta South', 'Ado-Odo/Ota', 'Ewekoro', 'Ifo', 'Ijebu East', 'Ijebu North',
      'Ijebu North East', 'Ijebu Ode', 'Ikenne', 'Imeko Afon', 'Ipokia', 'Obafemi Owode', 'Odeda', 'Odogbolu', 'Ogun Waterside',
      'Remo North', 'Sagamu', 'Yewa North', 'Yewa South']
    else array[]::text[] end), false)
$$;

-- Registering a hospital now takes its LGA (required).
drop function if exists public.add_hospital(text, text, text, double precision, double precision, text, int, int, int, boolean);
drop function if exists public.add_hospital(text, text, text, double precision, double precision, text, int, int, int, boolean, text);
create function public.add_hospital(
  p_name text, p_address text, p_city text, p_latitude double precision, p_longitude double precision,
  p_emergency_phone text, p_beds_total int default 0, p_beds_available int default 0, p_icu_available int default 0,
  p_is_intake_active boolean default true, p_lga text default null
) returns public.hospitals
language plpgsql security definer set search_path = public as $$
declare me public.profiles; h public.hospitals; total int;
begin
  me := public.require_actor(array['system_admin']::public.user_role[]);
  p_name := btrim(coalesce(p_name, '')); p_address := btrim(coalesce(p_address, '')); p_city := btrim(coalesce(p_city, ''));
  p_lga := btrim(coalesce(p_lga, ''));
  if p_name = '' or p_address = '' or p_city = '' then perform public.fail('Enter the hospital name, address and city.'); end if;
  if char_length(p_name) > 120 or char_length(p_address) > 200 or char_length(p_city) > 60 then
    perform public.fail('Shorten the hospital name (120), address (200) or city (60 characters).');
  end if;
  if not public.lga_ok(p_city, p_lga) then perform public.fail('Choose the hospital’s local government area.'); end if;
  if btrim(coalesce(p_emergency_phone, '')) !~ '^\+?[0-9\s-]{7,16}$' then perform public.fail('Enter a valid emergency phone number.'); end if;
  if exists (select 1 from public.hospitals where lower(btrim(name)) = lower(p_name)) then
    perform public.fail('A hospital with this name is already registered.');
  end if;
  if p_latitude is null or p_longitude is null or abs(p_latitude) > 90 or abs(p_longitude) > 180 then
    perform public.fail('Enter a valid map location (latitude and longitude).');
  end if;
  total := least(5000, greatest(0, coalesce(p_beds_total, 0)));
  insert into public.hospitals (name, address, city, lga, latitude, longitude, emergency_phone, is_intake_active, beds_total, beds_available, icu_available)
  values (p_name, p_address, p_city, p_lga, p_latitude, p_longitude, btrim(p_emergency_phone), coalesce(p_is_intake_active, true), total,
          least(total, greatest(0, coalesce(p_beds_available, 0))), least(total, greatest(0, coalesce(p_icu_available, 0))))
  returning * into h;
  perform public.log_audit(me.id, 'Registered hospital', 'hospital', h.id::text, format('%s, %s', h.name, h.lga));
  return h;
end $$;

-- Admin: set or correct the LGA of a hospital already listed.
create or replace function public.set_hospital_lga(p_hospital uuid, p_lga text) returns public.hospitals
language plpgsql security definer set search_path = public as $$
declare me public.profiles; h public.hospitals;
begin
  me := public.require_actor(array['system_admin']::public.user_role[]);
  select * into h from public.hospitals where id = p_hospital for update;
  if not found then perform public.fail('This hospital is no longer listed.'); end if;
  if not public.lga_ok(h.city, p_lga) then perform public.fail(format('Choose a local government area in %s.', h.city)); end if;
  if h.lga is not distinct from btrim(p_lga) then return h; end if;
  update public.hospitals set lga = btrim(p_lga) where id = p_hospital returning * into h;
  perform public.log_audit(me.id, 'Set local government area', 'hospital', h.id::text, format('%s, %s', h.name, h.lga));
  return h;
end $$;


create or replace function public.add_department(p_hospital uuid, p_name text, p_code text) returns public.departments
language plpgsql security definer set search_path = public as $$
declare me public.profiles; d public.departments;
begin
  me := public.require_manager(p_hospital);
  p_name := btrim(coalesce(p_name, '')); p_code := upper(btrim(coalesce(p_code, '')));
  if p_name = '' or p_code = '' then perform public.fail('Enter a department name and short code.'); end if;
  if char_length(p_name) > 80 then perform public.fail('Keep the department name under 80 characters.'); end if;
  if p_code !~ '^[A-Z0-9]{1,5}$' then perform public.fail('Use 1 to 5 letters or numbers for the short code, like OPH.'); end if;
  if exists (select 1 from public.departments where hospital_id = p_hospital and (lower(name) = lower(p_name) or code = p_code)) then
    perform public.fail('This hospital already has a department with that name or code.');
  end if;
  insert into public.departments (hospital_id, name, code) values (p_hospital, p_name, p_code) returning * into d;
  perform public.log_audit(me.id, 'Added department', 'hospital', p_hospital::text, d.name);
  return d;
end $$;

-- Replace the signed-in doctor's weekly hours.
-- p_rows: [{"day_of_week":1,"start_time":"08:00","end_time":"14:00","slot_duration_minutes":20}, ...]
create or replace function public.save_schedule(p_rows jsonb) returns setof public.doctor_schedules
language plpgsql security definer set search_path = public as $$
declare me public.profiles; r jsonb; weekly int := 0; s int; e int; slot int;
begin
  me := public.require_actor(array['doctor']::public.user_role[]);
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 7 then perform public.fail('Send one row per working day.'); end if;
  delete from public.doctor_schedules where doctor_id = me.id;
  for r in select * from jsonb_array_elements(p_rows) loop
    if (r ->> 'start_time') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or (r ->> 'end_time') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
      perform public.fail('Enter times like 08:00.');
    end if;
    s := public.hhmm_minutes(r ->> 'start_time'); e := public.hhmm_minutes(r ->> 'end_time');
    slot := (r ->> 'slot_duration_minutes')::int;
    if slot is null or slot < 5 or slot > 120 then perform public.fail('Pick a slot length between 5 and 120 minutes.'); end if;
    if e - s < slot then perform public.fail('Some days end before the first slot finishes. Fix the highlighted rows.'); end if;
    insert into public.doctor_schedules (doctor_id, day_of_week, start_time, end_time, slot_duration_minutes)
    values (me.id, (r ->> 'day_of_week')::int, r ->> 'start_time', r ->> 'end_time', slot);
    weekly := weekly + (e - s) / slot;
  end loop;
  perform public.log_audit(me.id, 'Updated hospital hours', 'profile', me.id::text, format('%s slots a week', weekly));
  return query select * from public.doctor_schedules where doctor_id = me.id order by day_of_week;
end $$;

-- ---------------------------------------------------------------------------
-- Appointments (Appointment Manager, FR-03..FR-05)
-- ---------------------------------------------------------------------------
create or replace function public.book_appointment(
  p_hospital uuid, p_department uuid, p_doctor uuid, p_date date, p_time text, p_reason text default ''
) returns public.appointments
language plpgsql security definer set search_path = public as $$
declare
  me public.profiles; today date := public.today_ng(); s public.doctor_schedules; m int;
  doc public.profiles; dept public.departments; hosp public.hospitals; ref text; created public.appointments;
  taken_msg constant text := 'Someone booked this time a moment ago. Pick another slot.';
begin
  me := public.require_actor(array['patient']::public.user_role[]);
  if p_date is null or p_date < today then perform public.fail('Pick a date from today onwards.'); end if;
  if p_date > today + 60 then perform public.fail('Bookings open up to 60 days ahead. Pick an earlier date.'); end if;

  -- The time must be a real slot on the doctor's schedule for that weekday.
  select * into s from public.doctor_schedules where doctor_id = p_doctor and day_of_week = extract(dow from p_date)::int;
  if not found or coalesce(p_time, '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
    perform public.fail('That time isn’t in the doctor’s schedule. Pick one of the listed slots.');
  end if;
  m := public.hhmm_minutes(p_time);
  if m < public.hhmm_minutes(s.start_time) or m + s.slot_duration_minutes > public.hhmm_minutes(s.end_time)
     or (m - public.hhmm_minutes(s.start_time)) % s.slot_duration_minutes <> 0 then
    perform public.fail('That time isn’t in the doctor’s schedule. Pick one of the listed slots.');
  end if;
  if p_date = today and m <= public.minutes_now_ng() + 15 then perform public.fail(taken_msg, 'slot_taken'); end if;

  select * into doc from public.profiles where id = p_doctor and role = 'doctor';
  select * into dept from public.departments where id = p_department;
  if doc.id is null or dept.id is null or doc.department_id is distinct from dept.id
     or doc.hospital_id is distinct from p_hospital or dept.hospital_id <> p_hospital then
    perform public.fail('This doctor doesn’t work in that department. Start the booking again.');
  end if;

  -- One booking at a time per patient, so the limits below can't be raced.
  perform pg_advisory_xact_lock(hashtext('book:' || me.id::text));
  if exists (select 1 from public.appointments where patient_id = me.id and status in ('scheduled', 'confirmed')
             and appointment_date = p_date and appointment_time = p_time) then
    perform public.fail('You already have an appointment at this time. Pick another slot.');
  end if;
  if exists (select 1 from public.appointments where patient_id = me.id and status in ('scheduled', 'confirmed')
             and doctor_id = p_doctor and appointment_date = p_date) then
    perform public.fail('You already have a booking with this doctor on that day. Open it from My appointments.');
  end if;
  if (select count(*) from public.appointments where patient_id = me.id and status in ('scheduled', 'confirmed') and appointment_date >= today) >= 5 then
    perform public.fail('You can hold up to 5 upcoming appointments. Cancel one you no longer need, then book again.');
  end if;

  loop
    ref := 'APT-' || (1000 + floor(random() * 9000))::int;
    exit when not exists (select 1 from public.appointments where booking_reference = ref);
  end loop;

  begin
    insert into public.appointments (patient_id, hospital_id, department_id, doctor_id, appointment_date, appointment_time, status, booking_reference, reason)
    values (me.id, p_hospital, p_department, p_doctor, p_date, p_time, 'confirmed', ref, left(btrim(coalesce(p_reason, '')), 500))
    returning * into created;
  exception when unique_violation then
    perform public.fail(taken_msg, 'slot_taken'); -- FR-03: someone else took it in the same instant
  end;

  select * into hosp from public.hospitals where id = p_hospital;
  perform public.push_notification(me.id, 'Appointment confirmed',
    format('%s with %s at %s on %s, %s. Check in when you arrive to get your queue token.',
           ref, public.full_name(p_doctor), hosp.name, p_date, public.pretty_time(p_time)),
    array['in_app', 'sms', 'email']);
  perform public.log_audit(me.id, 'Booked appointment', 'appointment', created.id::text, ref);
  return created;
end $$;

create or replace function public.cancel_appointment(p_id uuid) returns public.appointments
language plpgsql security definer set search_path = public as $$
declare me public.profiles; a public.appointments;
begin
  me := public.require_actor();
  select * into a from public.appointments where id = p_id for update;
  if not found then perform public.fail('This appointment no longer exists.'); end if;
  if a.patient_id <> me.id then perform public.require_manager(a.hospital_id); end if;
  if a.status not in ('scheduled', 'confirmed') then perform public.fail('Only upcoming appointments can be cancelled.'); end if;
  if a.appointment_date < public.today_ng() then perform public.fail('This appointment has already passed.'); end if;
  if exists (select 1 from public.queue_entries where appointment_id = a.id) then
    perform public.fail('You’re already checked in. Speak to the front desk if you need to leave the queue.');
  end if;
  update public.appointments set status = 'cancelled' where id = a.id returning * into a;
  perform public.push_notification(a.patient_id, 'Appointment cancelled',
    format('%s has been cancelled. The slot is free for someone else.', a.booking_reference), array['in_app', 'email']);
  perform public.log_audit(me.id, 'Cancelled appointment', 'appointment', a.id::text, a.booking_reference);
  return a;
end $$;

-- FR-05: validate arrival and give the patient a place in today's queue.
create or replace function public.check_in(p_appointment uuid) returns public.queue_entries
language plpgsql security definer set search_path = public as $$
declare me public.profiles; a public.appointments; q public.queue_entries; today date := public.today_ng(); n int;
begin
  me := public.require_actor();
  select * into a from public.appointments where id = p_appointment for update;
  if not found then perform public.fail('This appointment no longer exists.'); end if;
  if a.patient_id <> me.id then perform public.require_manager(a.hospital_id); end if;
  select * into q from public.queue_entries where appointment_id = a.id;
  if found then return q; end if;
  if a.status not in ('scheduled', 'confirmed') then perform public.fail('This appointment was cancelled or has ended, so it can’t be checked in.'); end if;
  if a.appointment_date <> today then perform public.fail('Check-in opens on the day of your appointment.'); end if;
  if public.hhmm_minutes(a.appointment_time) - public.minutes_now_ng() > 120 then
    perform public.fail('Check-in opens 2 hours before your appointment time. Come back a little later.');
  end if;
  perform pg_advisory_xact_lock(hashtext(format('token:%s:%s:regular', a.hospital_id, today)));
  select coalesce(max(token_number), 0) + 1 into n from public.queue_entries
    where hospital_id = a.hospital_id and queue_date = today and queue_type = 'regular';
  insert into public.queue_entries (hospital_id, department_id, doctor_id, appointment_id, patient_id, token_code, queue_type, token_number, queue_date)
  values (a.hospital_id, a.department_id, a.doctor_id, a.id, a.patient_id, 'REG-' || lpad(n::text, 3, '0'), 'regular', n, today)
  returning * into q;
  update public.appointments set status = 'confirmed' where id = a.id;
  perform public.push_notification(a.patient_id, format('You’re checked in: %s', q.token_code),
    'Keep this page open. We’ll alert you when the doctor calls your token.');
  perform public.log_audit(me.id, 'Checked in', 'queue', q.id::text, format('%s, token %s', a.booking_reference, q.token_code));
  return q;
end $$;

-- ---------------------------------------------------------------------------
-- Emergencies and referrals (Emergency + Referral Managers, UC-08, FR-10)
-- ---------------------------------------------------------------------------
-- Shared by submit_emergency (signed-in patient) and submit_sos (no account).
create or replace function public.create_emergency(
  p_patient uuid, p_hospital uuid, p_category text, p_severity text, p_symptoms text,
  p_lat double precision, p_lng double precision, p_referred_from uuid,
  p_sos boolean default false, p_on_behalf boolean default false, p_landmark text default '',
  p_caller_phone text default '', p_caller_name text default ''
) returns public.emergency_requests
language plpgsql security definer set search_path = public as $$
declare
  h public.hospitals; parent public.emergency_requests; cur uuid; ref text; created public.emergency_requests;
  kind text; staff record; symptoms text := left(btrim(coalesce(p_symptoms, '')), 1000);
begin
  if p_category is null or p_category not in ('cardiac', 'breathing', 'trauma', 'stroke', 'obstetric', 'paediatric', 'poisoning', 'other') then
    perform public.fail('Choose what kind of emergency this is.');
  end if;
  if p_severity is null or p_severity not in ('critical', 'urgent', 'standard') then perform public.fail('Choose how serious it is.'); end if;
  if char_length(symptoms) < 10 then perform public.fail('Describe the symptoms in a few words so the team can prepare.'); end if;
  if p_lat is null or p_lng is null or abs(p_lat) > 90 or abs(p_lng) > 180 then
    perform public.fail('We couldn’t read your location. Turn on location or pick your area, then try again.');
  end if;
  if not exists (select 1 from public.profiles where id = p_patient and role = 'patient') then perform public.not_allowed(); end if;

  select * into h from public.hospitals where id = p_hospital for update;
  if not found then perform public.fail('This hospital is no longer listed. Pick another one.'); end if;
  if not h.is_intake_active or h.beds_available <= 0 then
    perform public.fail(format('%s isn’t taking emergencies right now. Pick another hospital with free beds.', h.name));
  end if;
  if exists (select 1 from public.emergency_requests where patient_id = p_patient and status = 'pending') then
    perform public.fail('You already have a request waiting for a reply. Open it to follow its progress, or cancel it first.');
  end if;

  if p_referred_from is not null then
    select * into parent from public.emergency_requests where id = p_referred_from;
    if not found or parent.patient_id <> p_patient or parent.status <> 'declined' then perform public.not_allowed(); end if;
    if exists (select 1 from public.emergency_requests where referred_from_id = parent.id) then
      perform public.fail('This request has already been sent to another hospital.');
    end if;
    cur := parent.id;
    while cur is not null loop
      if (select hospital_id from public.emergency_requests where id = cur) = p_hospital then
        perform public.fail(format('%s has already declined this case. Pick another hospital.', h.name));
      end if;
      select referred_from_id into cur from public.emergency_requests where id = cur;
    end loop;
  end if;

  if exists (select 1 from public.queue_entries where patient_id = p_patient and queue_type = 'emergency'
             and status in ('waiting', 'called', 'in_consultation')) then
    perform public.fail('You already have an emergency token in a queue. Show it at the hospital entrance.');
  end if;

  loop
    ref := 'ER-' || (20000 + floor(random() * 9999))::int;
    exit when not exists (select 1 from public.emergency_requests where reference = ref);
  end loop;

  insert into public.emergency_requests (reference, patient_id, hospital_id, triage_category, severity, symptoms,
    patient_lat, patient_lng, referred_from_id, via_sos, on_behalf, caller_landmark)
  values (ref, p_patient, p_hospital, p_category, p_severity::public.severity, symptoms, p_lat, p_lng, p_referred_from,
    coalesce(p_sos, false), coalesce(p_sos and p_on_behalf, false), nullif(left(btrim(coalesce(p_landmark, '')), 160), ''))
  returning * into created;

  kind := case p_category
    when 'cardiac' then 'Chest pain or heart' when 'breathing' then 'Breathing difficulty' when 'trauma' then 'Injury or accident'
    when 'stroke' then 'Stroke signs' when 'obstetric' then 'Pregnancy emergency' when 'paediatric' then 'Sick child'
    when 'poisoning' then 'Poisoning or overdose' else 'Something else' end;
  for staff in select id from public.profiles where role = 'hospital_admin' and hospital_id = p_hospital loop
    if p_sos then
      perform public.push_notification(staff.id, format('SOS alert %s', ref),
        format('%s, %s. %s on %s is waiting for a call back. Open the triage desk.', kind, p_severity, coalesce(nullif(p_caller_name, ''), 'A caller'), p_caller_phone));
    else
      perform public.push_notification(staff.id, format('Incoming emergency %s', ref), format('%s, %s. Review it on the triage desk.', kind, p_severity));
    end if;
  end loop;

  perform public.log_audit(p_patient,
    case when p_sos then case when p_referred_from is null then 'Raised SOS alert (no account)' else 'Re-routed SOS alert' end
         else case when p_referred_from is null then 'Sent emergency request' else 'Re-routed emergency' end end,
    'emergency', created.id::text, ref);
  return created;
end $$;

create or replace function public.submit_emergency(
  p_hospital uuid, p_category text, p_severity text, p_symptoms text,
  p_lat double precision, p_lng double precision, p_referred_from uuid default null
) returns public.emergency_requests
language plpgsql security definer set search_path = public as $$
declare me public.profiles;
begin
  me := public.require_actor(array['patient']::public.user_role[]);
  return public.create_emergency(me.id, p_hospital, p_category, p_severity, p_symptoms, p_lat, p_lng, p_referred_from);
end $$;

-- Public SOS button: no account, just a call-back number. Finds or creates a
-- guest record for that phone, then raises the request like any patient.
create or replace function public.submit_sos(
  p_name text, p_phone text, p_on_behalf boolean, p_landmark text,
  p_hospital uuid, p_category text, p_severity text, p_symptoms text,
  p_lat double precision, p_lng double precision, p_referred_from uuid default null
) returns public.emergency_requests
language plpgsql security definer set search_path = public as $$
declare
  phone text := btrim(coalesce(p_phone, '')); k text; nm text; first text; rest text;
  guest public.profiles; open_req public.emergency_requests;
begin
  k := public.phone_key(phone);
  if phone !~ '^\+?[0-9\s-]{10,16}$' or char_length(k) < 10 then
    perform public.fail('Enter a phone number the hospital can call back, like 0803 123 4567.');
  end if;
  -- No account means no login to rate-limit, so cap alerts per phone number.
  if (select count(*) from public.sos_attempts where phone_key = k and created_at > now() - interval '1 hour') >= 5 then
    perform public.fail('Too many alerts from this number in the last hour. Call 112 or the hospital’s emergency line.');
  end if;
  insert into public.sos_attempts (phone_key) values (k);

  nm := left(regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g'), 60);
  first := split_part(nm, ' ', 1);
  rest := nullif(btrim(substr(nm, char_length(first) + 1)), '');

  select * into guest from public.profiles where is_guest and phone_key = k for update;
  if found and p_referred_from is null then
    select * into open_req from public.emergency_requests where patient_id = guest.id and status = 'pending';
    if found then
      raise exception using errcode = 'P0001', hint = 'duplicate_sos',
        message = format('An alert from this number is already waiting for a reply (%s). Opening it now.', open_req.reference),
        detail = json_build_object('id', open_req.id, 'reference', open_req.reference)::text;
    end if;
  end if;

  if guest.id is null then
    insert into public.profiles (first_name, last_name, email, phone_number, role, is_guest)
    values (coalesce(nullif(first, ''), 'Emergency'), coalesce(rest, 'caller'), '', phone, 'patient', true)
    returning * into guest;
  elsif nm <> '' then
    update public.profiles set first_name = first, last_name = coalesce(rest, 'caller'), phone_number = phone
    where id = guest.id returning * into guest;
  end if;

  return public.create_emergency(guest.id, p_hospital, p_category, p_severity, p_symptoms, p_lat, p_lng, p_referred_from,
    true, coalesce(p_on_behalf, false), p_landmark, phone, coalesce(nullif(nm, ''), 'A caller'));
end $$;

-- Anyone holding the alert's id (the link / QR code) can follow it. Returns the
-- request, the caller's name and phone, every request in its referral chain,
-- and the queue token once accepted.
create or replace function public.sos_status(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare e public.emergency_requests; root uuid; caller public.profiles; chain jsonb; queue jsonb;
begin
  select * into e from public.emergency_requests where id = p_id and via_sos;
  if not found then return null; end if;
  select * into caller from public.profiles where id = e.patient_id;

  -- Walk up to the first request, then collect it and every re-route after it.
  root := e.id;
  while (select referred_from_id from public.emergency_requests where id = root) is not null loop
    select referred_from_id into root from public.emergency_requests where id = root;
  end loop;
  with recursive c as (
    select * from public.emergency_requests where id = root
    union all
    select r.* from public.emergency_requests r join c on r.referred_from_id = c.id
  )
  select coalesce(jsonb_agg(to_jsonb(c) order by c.created_at), '[]'::jsonb) into chain from c;

  select coalesce(jsonb_agg(to_jsonb(q)), '[]'::jsonb) into queue
  from public.queue_entries q where q.emergency_id in (select (x ->> 'id')::uuid from jsonb_array_elements(chain) x);

  return jsonb_build_object(
    'request', to_jsonb(e),
    'chain', chain,
    'queue', queue,
    'caller', jsonb_build_object('id', caller.id, 'first_name', caller.first_name, 'last_name', caller.last_name,
      'phone_number', caller.phone_number, 'email', '', 'role', 'patient', 'is_guest', true, 'created_at', caller.created_at)
  );
end $$;

create or replace function public.cancel_sos(p_id uuid) returns public.emergency_requests
language plpgsql security definer set search_path = public as $$
declare e public.emergency_requests;
begin
  select * into e from public.emergency_requests where id = p_id for update;
  if not found or not e.via_sos or not exists (select 1 from public.profiles where id = e.patient_id and is_guest) then
    perform public.not_allowed();
  end if;
  if e.status <> 'pending' then perform public.fail('The hospital has already replied, so this can’t be cancelled here.'); end if;
  update public.emergency_requests set status = 'cancelled', decided_at = now() where id = e.id returning * into e;
  perform public.log_audit(e.patient_id, 'Cancelled emergency', 'emergency', e.id::text, e.reference);
  return e;
end $$;

create or replace function public.cancel_emergency(p_id uuid) returns public.emergency_requests
language plpgsql security definer set search_path = public as $$
declare me public.profiles; e public.emergency_requests;
begin
  me := public.require_actor();
  select * into e from public.emergency_requests where id = p_id for update;
  if not found then perform public.fail('This request no longer exists.'); end if;
  if e.patient_id <> me.id then perform public.not_allowed(); end if;
  if e.status <> 'pending' then perform public.fail('The hospital has already replied, so this can’t be cancelled here.'); end if;
  update public.emergency_requests set status = 'cancelled', decided_at = now() where id = e.id returning * into e;
  perform public.log_audit(me.id, 'Cancelled emergency', 'emergency', e.id::text, e.reference);
  return e;
end $$;

create or replace function public.accept_emergency(p_id uuid) returns public.emergency_requests
language plpgsql security definer set search_path = public as $$
declare me public.profiles; e public.emergency_requests; h public.hospitals; n int; today date := public.today_ng(); tok text;
begin
  select * into e from public.emergency_requests where id = p_id for update;
  if not found then perform public.fail('This request no longer exists.'); end if;
  me := public.require_manager(e.hospital_id);
  if e.status <> 'pending' then perform public.fail('This request has already been handled.'); end if;
  select * into h from public.hospitals where id = e.hospital_id for update;
  if h.beds_available <= 0 then
    perform public.fail('No free beds are recorded. Update capacity in Settings first, or decline with a reason.');
  end if;
  perform pg_advisory_xact_lock(hashtext(format('token:%s:%s:emergency', e.hospital_id, today)));
  select coalesce(max(token_number), 0) + 1 into n from public.queue_entries
    where hospital_id = e.hospital_id and queue_date = today and queue_type = 'emergency';
  tok := 'EMG-' || lpad(n::text, 3, '0');
  update public.emergency_requests set status = 'accepted', token_code = tok, decided_at = now() where id = e.id returning * into e;
  insert into public.queue_entries (hospital_id, emergency_id, patient_id, token_code, queue_type, token_number, queue_date)
  values (e.hospital_id, e.id, e.patient_id, tok, 'emergency', n, today);
  update public.hospitals set beds_available = beds_available - 1 where id = h.id;
  perform public.push_notification(e.patient_id, format('Accepted: %s', tok),
    format('%s is expecting you. Show token %s at the emergency entrance.', h.name, tok));
  perform public.log_audit(me.id, 'Accepted emergency', 'emergency', e.id::text, format('%s, token %s', e.reference, tok));
  return e;
end $$;

create or replace function public.decline_emergency(p_id uuid, p_reason text) returns public.emergency_requests
language plpgsql security definer set search_path = public as $$
declare me public.profiles; e public.emergency_requests; reason text := left(btrim(coalesce(p_reason, '')), 300);
begin
  select * into e from public.emergency_requests where id = p_id for update;
  if not found then perform public.fail('This request no longer exists.'); end if;
  me := public.require_manager(e.hospital_id);
  if e.status <> 'pending' then perform public.fail('This request has already been handled.'); end if;
  if reason = '' then perform public.fail('Give a reason so the patient knows where to go next.'); end if;
  update public.emergency_requests set status = 'declined', refusal_reason = reason, decided_at = now() where id = e.id returning * into e;
  perform public.push_notification(e.patient_id, format('%s can’t take this case', (select name from public.hospitals where id = e.hospital_id)),
    format('Reason: %s. Open your request to see the nearest hospitals with space.', reason));
  perform public.log_audit(me.id, 'Declined emergency', 'emergency', e.id::text, format('%s: %s', e.reference, reason));
  return e;
end $$;

-- ---------------------------------------------------------------------------
-- Queue (multi-tier, non-preemptive: emergencies first, then check-in order)
-- ---------------------------------------------------------------------------
-- Every queue move: only a doctor at this facility, only on their own patient
-- (or an unassigned emergency), and only from the states that make sense.
create or replace function public.queue_move(p_entry uuid, p_from public.queue_status[]) returns public.queue_entries
language plpgsql security definer set search_path = public as $$
declare me public.profiles; q public.queue_entries;
begin
  me := public.require_actor(array['doctor']::public.user_role[]);
  select * into q from public.queue_entries where id = p_entry for update;
  if not found then perform public.fail('This token is no longer in the queue.'); end if;
  if me.hospital_id is distinct from q.hospital_id then perform public.not_allowed(); end if;
  if q.doctor_id is distinct from me.id and not (q.status = 'waiting' and q.doctor_id is null and q.queue_type = 'emergency') then
    perform public.not_allowed('This patient is with another doctor.');
  end if;
  if not (q.status = any (p_from)) then perform public.fail('This token has moved on already. The list will refresh.'); end if;
  return q;
end $$;

create or replace function public.call_next() returns public.queue_entries
language plpgsql security definer set search_path = public as $$
declare me public.profiles; q public.queue_entries; takes_emg boolean; today date := public.today_ng();
begin
  me := public.require_actor(array['doctor']::public.user_role[]);
  perform pg_advisory_xact_lock(hashtext('call:' || me.id::text));
  if exists (select 1 from public.queue_entries where hospital_id = me.hospital_id and queue_date = today
             and doctor_id = me.id and status in ('called', 'in_consultation')) then
    perform public.fail('Finish or flag the current patient before calling the next one.');
  end if;
  -- Unassigned emergency tokens go to General Medicine doctors, whoever calls first.
  takes_emg := exists (select 1 from public.departments where id = me.department_id and code = 'GEN');
  select * into q from public.queue_entries
  where hospital_id = me.hospital_id and queue_date = today and status = 'waiting'
    and ((queue_type = 'emergency' and (doctor_id = me.id or (doctor_id is null and takes_emg)))
      or (queue_type = 'regular' and doctor_id = me.id))
  order by (queue_type = 'emergency') desc, coalesce(sort_key, token_number)
  limit 1
  for update skip locked;
  if not found then return null; end if;
  update public.queue_entries set status = 'called', doctor_id = me.id, call_count = call_count + 1, called_at = now()
  where id = q.id returning * into q;
  perform public.push_notification(q.patient_id, format('%s, it’s your turn', q.token_code),
    format('Please go to %s’s consulting room now.', btrim(concat_ws(' ', me.title, me.last_name))));
  perform public.log_audit(me.id, 'Called', 'queue', q.id::text, q.token_code);
  return q;
end $$;

create or replace function public.recall_token(p_entry uuid) returns public.queue_entries
language plpgsql security definer set search_path = public as $$
declare q public.queue_entries;
begin
  q := public.queue_move(p_entry, array['called']::public.queue_status[]);
  update public.queue_entries set call_count = call_count + 1, called_at = now() where id = q.id returning * into q;
  perform public.push_notification(q.patient_id, format('%s, second call', q.token_code), 'The doctor is waiting for you. Please come to the consulting room.');
  perform public.log_audit(auth.uid(), 'Called again', 'queue', q.id::text, q.token_code);
  return q;
end $$;

create or replace function public.start_consult(p_entry uuid) returns public.queue_entries
language plpgsql security definer set search_path = public as $$
declare q public.queue_entries;
begin
  q := public.queue_move(p_entry, array['called']::public.queue_status[]);
  update public.queue_entries set status = 'in_consultation', started_at = now() where id = q.id returning * into q;
  perform public.log_audit(auth.uid(), 'Started consultation', 'queue', q.id::text, q.token_code);
  return q;
end $$;

create or replace function public.complete_consult(p_entry uuid, p_notes text default '') returns public.queue_entries
language plpgsql security definer set search_path = public as $$
declare q public.queue_entries; notes text := left(btrim(coalesce(p_notes, '')), 2000);
begin
  q := public.queue_move(p_entry, array['in_consultation']::public.queue_status[]);
  update public.queue_entries set status = 'completed', completed_at = now() where id = q.id returning * into q;
  if notes <> '' then
    insert into public.consult_notes (queue_entry_id, notes) values (q.id, notes)
    on conflict (queue_entry_id) do update set notes = excluded.notes, updated_at = now();
  end if;
  update public.appointments set status = 'completed' where id = q.appointment_id;
  perform public.push_notification(q.patient_id, 'Consultation complete',
    format('Thanks for visiting. Your notes for %s are saved to your record.', q.token_code), array['in_app', 'email']);
  perform public.log_audit(auth.uid(), 'Completed consultation', 'queue', q.id::text, q.token_code);
  return q;
end $$;

-- 12a: after two calls, a no-show; otherwise move to the back of the line.
create or replace function public.flag_absent(p_entry uuid) returns text
language plpgsql security definer set search_path = public as $$
declare q public.queue_entries; back int;
begin
  q := public.queue_move(p_entry, array['called']::public.queue_status[]);
  if q.call_count >= 2 then
    update public.queue_entries set status = 'no_show' where id = q.id;
    update public.appointments set status = 'no_show' where id = q.appointment_id;
    perform public.push_notification(q.patient_id, format('%s marked absent', q.token_code), 'You missed two calls. Speak to the front desk to rejoin the queue.');
    perform public.log_audit(auth.uid(), 'Marked no-show', 'queue', q.id::text, q.token_code);
    return 'no_show';
  end if;
  select max(coalesce(sort_key, token_number)) + 1 into back from public.queue_entries
    where hospital_id = q.hospital_id and queue_date = q.queue_date;
  update public.queue_entries set status = 'waiting', sort_key = back where id = q.id;
  perform public.push_notification(q.patient_id, format('%s moved back', q.token_code),
    'You weren’t in the room when called, so you’ve been moved to the end of the line.');
  perform public.log_audit(auth.uid(), 'Moved to back of line', 'queue', q.id::text, q.token_code);
  return 'requeued';
end $$;

-- ---------------------------------------------------------------------------
-- API surface: lock everything, then open only the functions the app calls.
-- ---------------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon, authenticated;

-- Used inside RLS policies, views and column defaults, so the caller needs them.
grant execute on function
  public.today_ng(), public.minutes_now_ng(), public.phone_key(text), public.hhmm_minutes(text),
  public.my_role(), public.my_hospital(), public.is_sysadmin(), public.manages(uuid), public.staff_of(uuid),
  public.patient_visible_to_staff(uuid)
to anon, authenticated;

-- Anyone, signed in or not (public SOS button, register form).
grant execute on function
  public.submit_sos(text, text, boolean, text, uuid, text, text, text, double precision, double precision, uuid),
  public.sos_status(uuid), public.cancel_sos(uuid), public.phone_available(text)
to anon, authenticated;

-- Signed-in users; each function checks the role itself.
grant execute on function
  public.update_my_profile(text, text, text), public.mark_notifications_read(),
  public.set_intake(uuid, boolean), public.update_capacity(uuid, int, int, int, text),
  public.add_hospital(text, text, text, double precision, double precision, text, int, int, int, boolean, text),
  public.add_department(uuid, text, text), public.save_schedule(jsonb),
  public.book_appointment(uuid, uuid, uuid, date, text, text), public.cancel_appointment(uuid), public.check_in(uuid),
  public.submit_emergency(uuid, text, text, text, double precision, double precision, uuid),
  public.cancel_emergency(uuid), public.accept_emergency(uuid), public.decline_emergency(uuid, text),
  public.call_next(), public.recall_token(uuid), public.start_consult(uuid), public.complete_consult(uuid, text),
  public.flag_absent(uuid)
to authenticated;

-- Supabase Auth inserts into auth.users as this role, which fires the sign-up trigger.
grant execute on function public.handle_new_user() to supabase_auth_admin;

-- New functions in this schema stay private unless granted on purpose.
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
