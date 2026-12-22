-- Staff accounts and password resets. Run after 20261221000100_queue_board.sql. Safe to run more than once.
--
-- Who creates which account:
--   * Patients sign themselves up on the register page (handle_new_user).
--   * The admin (system_admin) creates doctor and hospital staff accounts from
--     the Users page. Creating a login needs the service role, so the
--     create-account Edge Function makes the Auth user and then calls
--     admin_create_profile below, which re-checks every rule.
--   * The admin sets a temporary password; must_change_password makes the new
--     user choose their own on first sign-in.

alter table public.profiles add column if not exists must_change_password boolean not null default false;

-- Called only by the create-account Edge Function (service role), with the id
-- of the signed-in person who asked, taken from their verified token.
create or replace function public.admin_create_profile(
  p_caller uuid, p_user uuid, p_email text, p_first_name text, p_last_name text, p_phone text,
  p_role public.user_role, p_hospital uuid, p_department uuid default null, p_title text default null
) returns public.profiles
language plpgsql security definer set search_path = public as $$
declare
  first text := left(btrim(coalesce(p_first_name, '')), 60);
  last text := left(btrim(coalesce(p_last_name, '')), 60);
  phone text := btrim(coalesce(p_phone, ''));
  created public.profiles;
begin
  if not exists (select 1 from public.profiles where id = p_caller and role = 'system_admin' and not is_guest) then
    perform public.not_allowed('Only an admin can create doctor and staff accounts.');
  end if;
  if p_role not in ('doctor', 'hospital_admin') then
    perform public.fail('Choose Doctor or Hospital staff. Patients create their own accounts.');
  end if;
  if first = '' or last = '' then perform public.fail('Enter their first and last name.'); end if;
  if phone !~ '^\+?[0-9\s-]{10,16}$' then perform public.fail('Enter a valid phone number, like 0803 123 4567.'); end if;
  if exists (select 1 from public.profiles where not is_guest and phone_key = public.phone_key(phone)) then
    perform public.fail('That phone number already belongs to an account.');
  end if;
  if not exists (select 1 from public.hospitals where id = p_hospital) then
    perform public.fail('Choose the hospital this account works at.');
  end if;
  if p_role = 'doctor' and not exists (select 1 from public.departments where id = p_department and hospital_id = p_hospital) then
    perform public.fail('Choose the doctor’s department at that hospital.');
  end if;

  insert into public.profiles (id, first_name, last_name, email, phone_number, role, hospital_id, department_id, title, must_change_password)
  values (p_user, first, last, lower(btrim(p_email)), phone, p_role, p_hospital,
          case when p_role = 'doctor' then p_department end,
          case when p_role = 'doctor' then nullif(left(btrim(coalesce(p_title, '')), 20), '') end,
          true)
  returning * into created;

  perform public.log_audit(p_caller, case when p_role = 'doctor' then 'Created doctor account' else 'Created staff account' end,
    'profile', created.id::text, created.email);
  perform public.push_notification(created.id, 'Welcome to Life-Grid',
    'Your account was created by an administrator. Choose your own password when you first sign in.', array['in_app']);
  return created;
end $$;

-- After the person sets their own password in the app.
create or replace function public.password_changed() returns void
language sql security definer set search_path = public as $$
  update public.profiles set must_change_password = false where id = auth.uid() and must_change_password
$$;

revoke execute on function public.admin_create_profile(uuid, uuid, text, text, text, text, public.user_role, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.admin_create_profile(uuid, uuid, text, text, text, text, public.user_role, uuid, uuid, text) to service_role;
revoke execute on function public.password_changed() from public, anon;
grant execute on function public.password_changed() to authenticated;

-- Called only by the reset-password Edge Function (service role), before it
-- sets the new temporary password. Only doctor and hospital staff accounts can
-- be reset this way; the person must choose their own password at next sign-in.
create or replace function public.admin_mark_password_reset(p_caller uuid, p_user uuid) returns public.profiles
language plpgsql security definer set search_path = public as $$
declare target public.profiles;
begin
  if not exists (select 1 from public.profiles where id = p_caller and role = 'system_admin' and not is_guest) then
    perform public.not_allowed('Only an admin can reset passwords.');
  end if;
  select * into target from public.profiles where id = p_user and not is_guest for update;
  if not found or target.role not in ('doctor', 'hospital_admin') then
    perform public.fail('Only doctor and hospital staff passwords can be reset here. Patients use “Forgot password” on the sign-in page.');
  end if;
  update public.profiles set must_change_password = true where id = p_user returning * into target;
  perform public.log_audit(p_caller, 'Reset password', 'profile', target.id::text, target.email);
  perform public.push_notification(target.id, 'Your password was reset',
    'An administrator gave you a temporary password. Choose your own when you next sign in.', array['in_app']);
  return target;
end $$;

revoke execute on function public.admin_mark_password_reset(uuid, uuid) from public, anon, authenticated;
grant execute on function public.admin_mark_password_reset(uuid, uuid) to service_role;
