-- When each hospital last updated its beds, and one-tap bed changes.
-- Run after 20261227000100_hospital_lga.sql. Safe to run more than once.
--
-- beds_updated_at is when staff last set or confirmed the count. Accepting an
-- emergency still takes one bed off automatically, but does not move this time:
-- nobody has checked the count at that point.

-- Added without a default first, so hospitals already listed stay empty (we
-- don't know when their count was set); new hospitals get the current time.
alter table public.hospitals add column if not exists beds_updated_at timestamptz;
alter table public.hospitals alter column beds_updated_at set default now();

-- As before, and now records when the bed count was set.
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
    emergency_phone = coalesce(p_emergency_phone, emergency_phone),
    beds_updated_at = case when p_beds_available is null then beds_updated_at else now() end
  where id = p_hospital returning * into h;
  perform public.log_audit(me.id, 'Updated capacity', 'hospital', h.id::text, format('%s beds, %s ICU', h.beds_available, h.icu_available));
  return h;
end $$;

-- Triage desk: one bed freed (1), one bed taken (-1), or the count confirmed as
-- still right (0). Adds to the current count under a lock, so two people
-- tapping at once, or an emergency accepted meanwhile, are all counted.
create or replace function public.adjust_beds(p_hospital uuid, p_change int) returns public.hospitals
language plpgsql security definer set search_path = public as $$
declare me public.profiles; h public.hospitals;
begin
  me := public.require_manager(p_hospital);
  if p_change is null or p_change not in (-1, 0, 1) then perform public.fail('Change the count one bed at a time.'); end if;
  select * into h from public.hospitals where id = p_hospital for update;
  if not found then perform public.fail('This hospital is no longer listed.'); end if;
  if h.beds_available + p_change < 0 then perform public.fail('No free beds are left to take.'); end if;
  if h.beds_available + p_change > h.beds_total then
    perform public.fail('Every bed is already free. If the hospital has more beds, raise the total in Settings.');
  end if;
  update public.hospitals set beds_available = beds_available + p_change, beds_updated_at = now()
  where id = p_hospital returning * into h;
  perform public.log_audit(me.id,
    case p_change when 1 then 'Freed a bed' when -1 then 'Took a bed' else 'Confirmed bed count' end,
    'hospital', h.id::text, format('%s of %s beds free', h.beds_available, h.beds_total));
  return h;
end $$;

revoke execute on function public.adjust_beds(uuid, int) from public, anon;
grant execute on function public.adjust_beds(uuid, int) to authenticated;

notify pgrst, 'reload schema';
