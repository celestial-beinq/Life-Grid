-- Admin hardening. Run after 20261222000200_service_role_grants.sql. Safe to run more than once.
--
--   1. Switching off an account. The admin can take access away from a doctor or
--      hospital staff member who leaves (and give it back). A switched-off
--      account reads nothing and changes nothing, its open sessions end, and a
--      switched-off doctor no longer appears for booking or takes new bookings.
--   2. The first-sign-in password change can't be skipped. Before, calling
--      password_changed() cleared the flag while the temporary password (which
--      the admin knows) kept working. Now the flag clears only once the
--      password really differs from the temporary one.
--   3. A password reset signs the person out everywhere, and the reset-password
--      Edge Function writes the audit entry only after the password changed.

-- ---------------------------------------------------------------------------
-- 1. Switching off an account
-- ---------------------------------------------------------------------------
alter table public.profiles add column if not exists is_active boolean not null default true;

-- A switched-off account has no role, so no policy lets it read anyone else's data.
create or replace function public.my_role() returns public.user_role
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid() and not is_guest and is_active
$$;

create or replace function public.my_hospital() returns uuid
language sql stable security definer set search_path = public as $$
  select hospital_id from public.profiles where id = auth.uid() and not is_guest and is_active
$$;

-- Every write function starts here, so a switched-off account can't change anything.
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

-- Public doctor list (Doctors page and booking): switched-off doctors drop out.
create or replace view public.staff_directory as
  select id, first_name, last_name, title, role, hospital_id, department_id, created_at
  from public.profiles
  where role = 'doctor' and is_active;

-- And the database refuses new bookings with them, whatever the browser sends.
create or replace function public.require_active_doctor() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.profiles where id = new.doctor_id and role = 'doctor' and is_active) then
    perform public.fail('This doctor isn’t taking bookings right now. Choose another doctor.');
  end if;
  return new;
end $$;
drop trigger if exists appointments_active_doctor on public.appointments;
create trigger appointments_active_doctor before insert on public.appointments
  for each row execute function public.require_active_doctor();

-- Ends every session of an account (other devices included). Some projects
-- don't let the database touch auth.sessions; the account is still blocked by
-- is_active / must_change_password, so a failure here is not an error.
create or replace function public.end_sessions(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from auth.sessions where user_id = p_user;
exception when others then
  null;
end $$;

create or replace function public.set_account_active(p_user uuid, p_active boolean) returns public.profiles
language plpgsql security definer set search_path = public as $$
declare me public.profiles; target public.profiles;
begin
  me := public.require_actor(array['system_admin']::public.user_role[]);
  if p_user = me.id then perform public.fail('You can’t switch off your own account.'); end if;
  select * into target from public.profiles where id = p_user and not is_guest for update;
  if not found or target.role not in ('doctor', 'hospital_admin') then
    perform public.fail('Only doctor and hospital staff accounts can be switched off here.');
  end if;
  if target.is_active = coalesce(p_active, true) then return target; end if;
  update public.profiles set is_active = coalesce(p_active, true) where id = p_user returning * into target;
  if not target.is_active then perform public.end_sessions(target.id); end if;
  perform public.log_audit(me.id, case when target.is_active then 'Restored account access' else 'Switched off account' end,
    'profile', target.id::text, target.email);
  return target;
end $$;

-- ---------------------------------------------------------------------------
-- 2. Temporary passwords
-- ---------------------------------------------------------------------------
-- The stored hash of each temporary password an admin set. Private: no API role can read it.
create table if not exists public.temp_passwords (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  password_hash text not null,
  set_at timestamptz not null default now()
);
alter table public.temp_passwords enable row level security;
revoke all on public.temp_passwords from anon, authenticated;

-- Whenever an admin flags an account (new account or reset), remember which
-- password is the temporary one, and end the account's other sessions.
create or replace function public.remember_temp_password() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.temp_passwords (user_id, password_hash, set_at)
  select u.id, u.encrypted_password, now() from auth.users u where u.id = new.id and u.encrypted_password is not null
  on conflict (user_id) do update set password_hash = excluded.password_hash, set_at = excluded.set_at;
  perform public.end_sessions(new.id);
  return null;
end $$;
drop trigger if exists profiles_temp_password on public.profiles;
create trigger profiles_temp_password after insert or update of must_change_password on public.profiles
  for each row when (new.must_change_password) execute function public.remember_temp_password();

-- After the person sets their own password in the app. Refuses while the
-- temporary password is still the one in use.
create or replace function public.password_changed() returns void
language plpgsql security definer set search_path = public as $$
declare temp_hash text; current_hash text;
begin
  select password_hash into temp_hash from public.temp_passwords where user_id = auth.uid();
  select encrypted_password into current_hash from auth.users where id = auth.uid();
  if temp_hash is not null and current_hash is not distinct from temp_hash then
    perform public.fail('Choose a new password first: the temporary one can’t be kept.');
  end if;
  delete from public.temp_passwords where user_id = auth.uid();
  update public.profiles set must_change_password = false where id = auth.uid() and must_change_password;
end $$;

-- ---------------------------------------------------------------------------
-- 3. Password resets: check first, then the Edge Function changes the
-- password, then admin_mark_password_reset flags and logs it.
-- ---------------------------------------------------------------------------
create or replace function public.admin_check_password_reset(p_caller uuid, p_user uuid) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from public.profiles where id = p_caller and role = 'system_admin' and not is_guest and is_active) then
    perform public.not_allowed('Only an admin can reset passwords.');
  end if;
  if not exists (select 1 from public.profiles where id = p_user and not is_guest and role in ('doctor', 'hospital_admin')) then
    perform public.fail('Only doctor and hospital staff passwords can be reset here. Patients use “Forgot password” on the sign-in page.');
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
revoke execute on function public.require_active_doctor(), public.end_sessions(uuid), public.remember_temp_password()
  from public, anon, authenticated;
revoke execute on function public.set_account_active(uuid, boolean) from public, anon;
grant execute on function public.set_account_active(uuid, boolean) to authenticated;
revoke execute on function public.admin_check_password_reset(uuid, uuid) from public, anon, authenticated;
grant execute on function public.admin_check_password_reset(uuid, uuid) to service_role;
revoke execute on function public.password_changed() from public, anon;
grant execute on function public.password_changed() to authenticated;
grant select on public.staff_directory to anon, authenticated;

notify pgrst, 'reload schema';
