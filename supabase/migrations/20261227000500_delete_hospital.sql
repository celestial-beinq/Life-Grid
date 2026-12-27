-- Admin: delete a hospital. Run after 20261227000400_admin_edits.sql.
-- Safe to run more than once.
--
-- Only a hospital with no staff accounts and no patient records can be deleted,
-- so appointments, visits and emergencies are never lost. Its departments go
-- with it. The audit log keeps the hospital's name.

create or replace function public.admin_delete_hospital(p_hospital uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me public.profiles; h public.hospitals; staff int;
begin
  me := public.require_actor(array['system_admin']::public.user_role[]);
  -- The lock also holds back new bookings and accounts for this hospital until we finish.
  select * into h from public.hospitals where id = p_hospital for update;
  if not found then perform public.fail('This hospital is no longer listed.'); end if;

  if exists (select 1 from public.appointments where hospital_id = p_hospital)
     or exists (select 1 from public.queue_entries where hospital_id = p_hospital)
     or exists (select 1 from public.emergency_requests where hospital_id = p_hospital) then
    perform public.fail(format('%s has patient records, so it can’t be deleted.', h.name));
  end if;
  select count(*) into staff from public.profiles where hospital_id = p_hospital;
  if staff > 0 then
    perform public.fail(format('%s still has %s staff %s. Move them to another hospital in Users, then delete it.',
      h.name, staff, case when staff = 1 then 'account' else 'accounts' end));
  end if;

  delete from public.hospitals where id = p_hospital;
  perform public.log_audit(me.id, 'Deleted hospital', 'hospital', h.id::text, format('%s, %s', h.name, coalesce(h.lga, h.city)));
end $$;

revoke execute on function public.admin_delete_hospital(uuid) from public, anon;
grant execute on function public.admin_delete_hospital(uuid) to authenticated;

notify pgrst, 'reload schema';
