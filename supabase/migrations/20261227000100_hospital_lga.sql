-- Local government area for each hospital. Run after 20261226000100_admin_hardening.sql.
-- Safe to run more than once.
--
-- Patients can narrow the hospital list by LGA; the admin picks it when
-- registering a hospital and can set it for hospitals already listed.

alter table public.hospitals add column if not exists lga text;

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

-- The three starting hospitals from seed.sql.
update public.hospitals set lga = 'Obio-Akpor' where id = '6a1f0c3e-2b4d-4e8f-9a01-000000000001' and lga is null;
update public.hospitals set lga = 'Lagos Island' where id = '6a1f0c3e-2b4d-4e8f-9a01-000000000002' and lga is null;
update public.hospitals set lga = 'Abuja Municipal' where id = '6a1f0c3e-2b4d-4e8f-9a01-000000000003' and lga is null;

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

grant execute on function public.lga_ok(text, text) to anon, authenticated;
revoke execute on function public.add_hospital(text, text, text, double precision, double precision, text, int, int, int, boolean, text) from public, anon;
grant execute on function public.add_hospital(text, text, text, double precision, double precision, text, int, int, int, boolean, text) to authenticated;
revoke execute on function public.set_hospital_lga(uuid, text) from public, anon;
grant execute on function public.set_hospital_lga(uuid, text) to authenticated;

notify pgrst, 'reload schema';
