-- Ogun State. Run after 20261227000100_hospital_lga.sql. Safe to run more than once.
--
-- Ogun is listed as a whole state (city = 'Ogun') beside Lagos, Abuja and
-- Port Harcourt, with its 20 local government areas. The app's list is
-- src/app/core/lga.ts: change both together.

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

grant execute on function public.lga_ok(text, text) to anon, authenticated;
