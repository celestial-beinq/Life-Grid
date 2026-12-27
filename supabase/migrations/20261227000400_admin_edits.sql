-- Admin edits. Run after 20261227000300_bed_updates.sql. Safe to run more than once.
--
-- The admin can correct any detail of a listed hospital, and the details of a
-- doctor or hospital staff account (not its email: that is the sign-in).
-- Both re-check everything the registration forms check.

create or replace function public.admin_update_hospital(
  p_hospital uuid, p_name text, p_address text, p_city text, p_lga text,
  p_latitude double precision, p_longitude double precision, p_emergency_phone text,
  p_beds_total int, p_beds_available int, p_icu_available int
) returns public.hospitals
language plpgsql security definer set search_path = public as $$
declare me public.profiles; h public.hospitals; old public.hospitals; total int;
begin
  me := public.require_actor(array['system_admin']::public.user_role[]);
  select * into old from public.hospitals where id = p_hospital for update;
  if not found then perform public.fail('This hospital is no longer listed.'); end if;
  p_name := btrim(coalesce(p_name, '')); p_address := btrim(coalesce(p_address, ''));
  p_city := btrim(coalesce(p_city, '')); p_lga := btrim(coalesce(p_lga, ''));
  if p_name = '' or p_address = '' or p_city = '' then perform public.fail('Enter the hospital name, address and city.'); end if;
  if char_length(p_name) > 120 or char_length(p_address) > 200 or char_length(p_city) > 60 then
    perform public.fail('Shorten the hospital name (120), address (200) or city (60 characters).');
  end if;
  if not public.lga_ok(p_city, p_lga) then perform public.fail(format('Choose a local government area in %s.', p_city)); end if;
  if btrim(coalesce(p_emergency_phone, '')) !~ '^\+?[0-9\s-]{7,16}$' then perform public.fail('Enter a valid emergency phone number.'); end if;
  if exists (select 1 from public.hospitals where id <> p_hospital and lower(btrim(name)) = lower(p_name)) then
    perform public.fail('Another hospital already has this name.');
  end if;
  if p_latitude is null or p_longitude is null or abs(p_latitude) > 90 or abs(p_longitude) > 180 then
    perform public.fail('Enter a valid map location (latitude and longitude).');
  end if;
  total := coalesce(p_beds_total, old.beds_total);
  if total < 0 or total > 5000 then perform public.fail('Enter between 0 and 5,000 beds in total.'); end if;
  if coalesce(p_beds_available, old.beds_available) not between 0 and total
     or coalesce(p_icu_available, old.icu_available) not between 0 and total then
    perform public.fail('Free beds and ICU beds can’t be more than the total.');
  end if;

  update public.hospitals set
    name = p_name, address = p_address, city = p_city, lga = p_lga,
    latitude = p_latitude, longitude = p_longitude, emergency_phone = btrim(p_emergency_phone),
    beds_total = total,
    beds_available = coalesce(p_beds_available, old.beds_available),
    icu_available = coalesce(p_icu_available, old.icu_available),
    -- A changed bed count is a fresh count; otherwise keep when staff last set it.
    beds_updated_at = case
      when coalesce(p_beds_available, old.beds_available) <> old.beds_available or total <> old.beds_total then now()
      else beds_updated_at end
  where id = p_hospital returning * into h;

  perform public.log_audit(me.id, 'Edited hospital details', 'hospital', h.id::text, h.name);
  return h;
end $$;

create or replace function public.admin_update_staff(
  p_user uuid, p_first_name text, p_last_name text, p_phone text, p_title text,
  p_hospital uuid, p_department uuid default null
) returns public.profiles
language plpgsql security definer set search_path = public as $$
declare
  me public.profiles; target public.profiles; moved boolean; waiting int;
  first text := left(btrim(coalesce(p_first_name, '')), 60);
  last text := left(btrim(coalesce(p_last_name, '')), 60);
  phone text := btrim(coalesce(p_phone, ''));
begin
  me := public.require_actor(array['system_admin']::public.user_role[]);
  select * into target from public.profiles where id = p_user and not is_guest for update;
  if not found or target.role not in ('doctor', 'hospital_admin') then
    perform public.fail('Only doctor and hospital staff accounts can be edited here.');
  end if;
  if first = '' or last = '' then perform public.fail('Enter their first and last name.'); end if;
  if phone !~ '^\+?[0-9\s-]{10,16}$' then perform public.fail('Enter a valid phone number, like 0803 123 4567.'); end if;
  if exists (select 1 from public.profiles where id <> p_user and not is_guest and phone_key = public.phone_key(phone)) then
    perform public.fail('That phone number already belongs to another account.');
  end if;
  if not exists (select 1 from public.hospitals where id = p_hospital) then
    perform public.fail('Choose the hospital this account works at.');
  end if;
  if target.role = 'doctor' and not exists (select 1 from public.departments where id = p_department and hospital_id = p_hospital) then
    perform public.fail('Choose the doctor’s department at that hospital.');
  end if;

  -- A doctor with patients still booked or waiting can't be moved away from them.
  moved := target.role = 'doctor'
    and (target.hospital_id is distinct from p_hospital or target.department_id is distinct from p_department);
  if moved then
    select count(*) into waiting from public.appointments
    where doctor_id = p_user and appointment_date >= public.today_ng() and status in ('scheduled', 'confirmed');
    if waiting > 0 then
      perform public.fail(format('%s has %s upcoming %s here. Ask the hospital to cancel or finish %s before moving them.',
        public.full_name(p_user), waiting, case when waiting = 1 then 'booking' else 'bookings' end,
        case when waiting = 1 then 'it' else 'them' end));
    end if;
    if exists (select 1 from public.queue_entries where doctor_id = p_user and queue_date = public.today_ng()
               and status in ('waiting', 'called', 'in_consultation')) then
      perform public.fail(format('%s still has patients in today’s queue. Move them after the queue is finished.', public.full_name(p_user)));
    end if;
  end if;

  update public.profiles set
    first_name = first, last_name = last, phone_number = phone, hospital_id = p_hospital,
    department_id = case when target.role = 'doctor' then p_department end,
    title = case when target.role = 'doctor' then nullif(left(btrim(coalesce(p_title, '')), 20), '') end
  where id = p_user returning * into target;

  perform public.log_audit(me.id, 'Edited account details', 'profile', target.id::text, target.email);
  return target;
end $$;

revoke execute on function public.admin_update_hospital(uuid, text, text, text, text, double precision, double precision, text, int, int, int) from public, anon;
grant execute on function public.admin_update_hospital(uuid, text, text, text, text, double precision, double precision, text, int, int, int) to authenticated;
revoke execute on function public.admin_update_staff(uuid, text, text, text, text, uuid, uuid) from public, anon;
grant execute on function public.admin_update_staff(uuid, text, text, text, text, uuid, uuid) to authenticated;

notify pgrst, 'reload schema';
