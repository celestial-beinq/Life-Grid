-- Security hardening. Run after 20261218000300_functions.sql.
--
--   1. Rate limits per connection (IP) and per account, so scripts can't flood
--      SOS alerts, bookings, emergencies, phone look-ups or phone sign-ins.
--   2. SOS alerts get a private key. The phone that raised the alert keeps it and
--      can cancel or re-route; anyone else holding the link or QR code only sees
--      a masked view (no symptoms, no landmark, phone masked, rough location).
--   3. The public queue board hides who each token belongs to.
--   4. The audit log can't be edited or deleted, even by the database owner role.
--   5. Tables and functions created later stay private unless granted on purpose.

-- ---------------------------------------------------------------------------
-- 1. Rate limits
-- ---------------------------------------------------------------------------
create table if not exists public.rate_limits (
  bucket text not null,
  key text not null,
  created_at timestamptz not null default now()
);
create index if not exists rate_limits_idx on public.rate_limits (bucket, key, created_at);
alter table public.rate_limits enable row level security;
revoke all on public.rate_limits from anon, authenticated;

-- The caller's IP as seen by the Supabase API gateway (null outside the API).
create or replace function public.client_ip() returns text
language sql stable as $$
  select nullif(btrim(coalesce(h ->> 'cf-connecting-ip', split_part(h ->> 'x-forwarded-for', ',', 1), h ->> 'x-real-ip')), '')
  from (select nullif(current_setting('request.headers', true), '')::json as h) x
$$;

-- Allow p_max hits per p_key in a sliding p_window, else fail with hint 'rate_limited'.
-- A null key (seed scripts, SQL Editor) is never limited.
create or replace function public.throttle(p_bucket text, p_key text, p_max int, p_window interval, p_msg text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_key is null or p_key = '' then return; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_bucket || ':' || p_key, 0));
  delete from public.rate_limits where bucket = p_bucket and key = p_key and created_at < now() - p_window;
  if (select count(*) from public.rate_limits where bucket = p_bucket and key = p_key) >= p_max then
    perform public.fail(p_msg, 'rate_limited');
  end if;
  insert into public.rate_limits (bucket, key) values (p_bucket, p_key);
end $$;

-- Bookings: 10 an hour per account (the 5-upcoming cap still applies).
create or replace function public.limit_bookings() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.throttle('book', auth.uid()::text, 10, interval '1 hour',
    'You’ve made a lot of bookings in the last hour. Wait a while, then try again.');
  return new;
end $$;
drop trigger if exists appointments_rate_limit on public.appointments;
create trigger appointments_rate_limit before insert on public.appointments
  for each row execute function public.limit_bookings();

-- Emergencies: public SOS 10 an hour per connection (on top of 5 per phone);
-- signed-in requests 6 an hour per account. Re-routes count too.
create or replace function public.limit_emergencies() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.via_sos then
    perform public.throttle('sos-ip', public.client_ip(), 10, interval '1 hour',
      'Too many alerts from this connection in the last hour. Call 112 or the hospital’s emergency line.');
  else
    perform public.throttle('emergency', auth.uid()::text, 6, interval '1 hour',
      'Too many emergency requests in the last hour. Call 112 or the hospital’s emergency line.');
  end if;
  return new;
end $$;
drop trigger if exists emergency_rate_limit on public.emergency_requests;
create trigger emergency_rate_limit before insert on public.emergency_requests
  for each row execute function public.limit_emergencies();

-- Register form check: 20 look-ups per 10 minutes per connection, so the
-- phone list can't be scraped. Volatile because it records the hit.
drop function if exists public.phone_available(text);
create function public.phone_available(p_phone text) returns boolean
language plpgsql volatile security definer set search_path = public as $$
begin
  perform public.throttle('phone-check', public.client_ip(), 20, interval '10 minutes',
    'Too many checks from this connection. Wait a few minutes, then try again.');
  return not exists (select 1 from public.profiles where not is_guest and phone_key = public.phone_key(p_phone));
end $$;

-- Phone sign-in gate, called by the phone-login Edge Function (service role
-- only) before every attempt: 8 per phone and 30 per connection per 15 minutes.
create or replace function public.login_gate(p_phone_key text, p_ip text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.throttle('login-phone', public.phone_key(p_phone_key), 8, interval '15 minutes',
    'Too many sign-in attempts. Wait 15 minutes, then try again.');
  perform public.throttle('login-ip', nullif(left(p_ip, 64), ''), 30, interval '15 minutes',
    'Too many sign-in attempts. Wait 15 minutes, then try again.');
end $$;

-- ---------------------------------------------------------------------------
-- 2. SOS private key
-- ---------------------------------------------------------------------------
create table if not exists public.sos_keys (
  emergency_id uuid primary key references public.emergency_requests (id) on delete cascade,
  key_hash text not null
);
alter table public.sos_keys enable row level security;
revoke all on public.sos_keys from anon, authenticated;

create or replace function public.sos_key_ok(p_id uuid, p_key text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(p_key is not null and char_length(p_key) between 32 and 128 and exists (
    select 1 from public.sos_keys
    where emergency_id = p_id and key_hash = encode(extensions.digest(p_key, 'sha256'), 'hex')
  ), false)
$$;

-- "0809 555 1212" -> "0809 *** **12"
create or replace function public.mask_phone(p text) returns text
language sql immutable as $$
  select case when char_length(d) >= 7 then left(d, 4) || ' *** **' || right(d, 2) else '***' end
  from (select regexp_replace(coalesce(p, ''), '\D', '', 'g') as d) x
$$;

-- What a link-holder may see of a request: no symptoms or landmark, location to ~1 km.
create or replace function public.sos_public_view(r jsonb) returns jsonb
language sql immutable as $$
  select (r - 'symptoms' - 'caller_landmark') || jsonb_build_object(
    'symptoms', '',
    'patient_lat', round((r ->> 'patient_lat')::numeric, 2),
    'patient_lng', round((r ->> 'patient_lng')::numeric, 2))
$$;

-- Public SOS button. Returns { request, key }: the app keeps `key` on the phone
-- that raised the alert (never in the link or QR code). A re-route must present
-- the key of the declined alert and keeps the same key.
drop function if exists public.submit_sos(text, text, boolean, text, uuid, text, text, text, double precision, double precision, uuid);
drop function if exists public.submit_sos(text, text, boolean, text, uuid, text, text, text, double precision, double precision, uuid, text);
create function public.submit_sos(
  p_name text, p_phone text, p_on_behalf boolean, p_landmark text,
  p_hospital uuid, p_category text, p_severity text, p_symptoms text,
  p_lat double precision, p_lng double precision, p_referred_from uuid default null, p_key text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  phone text := btrim(coalesce(p_phone, '')); k text; nm text; first text; rest text; secret text;
  guest public.profiles; open_req public.emergency_requests; created public.emergency_requests;
begin
  if p_referred_from is not null then
    -- Re-route: only the phone holding the key, and always the same caller.
    if not public.sos_key_ok(p_referred_from, p_key) then perform public.not_allowed(); end if;
    select p.* into guest from public.emergency_requests e join public.profiles p on p.id = e.patient_id
    where e.id = p_referred_from and p.is_guest;
    if not found then perform public.not_allowed(); end if;
    phone := guest.phone_number; k := guest.phone_key; secret := p_key;
    nm := btrim(concat_ws(' ', nullif(guest.first_name, 'Emergency'), nullif(guest.last_name, 'caller')));
  else
    k := public.phone_key(phone);
    if phone !~ '^\+?[0-9\s-]{10,16}$' or char_length(k) < 10 then
      perform public.fail('Enter a phone number the hospital can call back, like 0803 123 4567.');
    end if;
    nm := left(regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g'), 60);
    secret := encode(extensions.gen_random_bytes(24), 'hex');
  end if;

  -- No account means no login to rate-limit, so cap alerts per phone number.
  if (select count(*) from public.sos_attempts where phone_key = k and created_at > now() - interval '1 hour') >= 5 then
    perform public.fail('Too many alerts from this number in the last hour. Call 112 or the hospital’s emergency line.', 'rate_limited');
  end if;
  insert into public.sos_attempts (phone_key) values (k);

  if p_referred_from is null then
    first := split_part(nm, ' ', 1);
    rest := nullif(btrim(substr(nm, char_length(first) + 1)), '');
    select * into guest from public.profiles where is_guest and phone_key = k for update;
    if found then
      select * into open_req from public.emergency_requests where patient_id = guest.id and status = 'pending';
      if found then
        -- Only the reference goes back: the open alert's id would let a stranger
        -- who knows this phone number follow it.
        raise exception using errcode = 'P0001', hint = 'duplicate_sos',
          message = format('An alert from this number is already waiting for a reply (%s). Use the link on the phone that sent it, or call the hospital.', open_req.reference),
          detail = json_build_object('reference', open_req.reference)::text;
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
  end if;

  created := public.create_emergency(guest.id, p_hospital, p_category, p_severity, p_symptoms, p_lat, p_lng, p_referred_from,
    true, coalesce(p_on_behalf, false), p_landmark, phone, coalesce(nullif(nm, ''), 'A caller'));
  insert into public.sos_keys (emergency_id, key_hash) values (created.id, encode(extensions.digest(secret, 'sha256'), 'hex'));
  return jsonb_build_object('request', to_jsonb(created), 'key', secret);
end $$;

-- Follow an alert. With the key: everything, and `owner` = true. With only the
-- link: status, hospital, referral chain and token, but masked personal details.
drop function if exists public.sos_status(uuid);
drop function if exists public.sos_status(uuid, text);
create function public.sos_status(p_id uuid, p_key text default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare e public.emergency_requests; root uuid; caller public.profiles; chain jsonb; queue jsonb; owner boolean;
begin
  select * into e from public.emergency_requests where id = p_id and via_sos;
  if not found then return null; end if;
  owner := public.sos_key_ok(p_id, p_key);
  select * into caller from public.profiles where id = e.patient_id;

  root := e.id;
  while (select referred_from_id from public.emergency_requests where id = root) is not null loop
    select referred_from_id into root from public.emergency_requests where id = root;
  end loop;
  with recursive c as (
    select * from public.emergency_requests where id = root
    union all
    select r.* from public.emergency_requests r join c on r.referred_from_id = c.id
  )
  select coalesce(jsonb_agg(case when owner then to_jsonb(c) else public.sos_public_view(to_jsonb(c)) end order by c.created_at), '[]'::jsonb)
  into chain from c;

  select coalesce(jsonb_agg(to_jsonb(q) - 'patient_id'), '[]'::jsonb) into queue
  from public.queue_entries q where q.emergency_id in (select (x ->> 'id')::uuid from jsonb_array_elements(chain) x);

  return jsonb_build_object(
    'owner', owner,
    'request', case when owner then to_jsonb(e) else public.sos_public_view(to_jsonb(e)) end,
    'chain', chain,
    'queue', queue,
    'caller', jsonb_build_object('id', caller.id, 'first_name', caller.first_name,
      'last_name', case when owner or caller.last_name = 'caller' then caller.last_name else left(caller.last_name, 1) || '.' end,
      'phone_number', case when owner then caller.phone_number else public.mask_phone(caller.phone_number) end,
      'email', '', 'role', 'patient', 'is_guest', true, 'created_at', caller.created_at)
  );
end $$;

-- Cancel needs the key, so a relative with the QR code can't call off the team.
drop function if exists public.cancel_sos(uuid);
drop function if exists public.cancel_sos(uuid, text);
create function public.cancel_sos(p_id uuid, p_key text) returns public.emergency_requests
language plpgsql security definer set search_path = public as $$
declare e public.emergency_requests;
begin
  if not public.sos_key_ok(p_id, p_key) then perform public.not_allowed(); end if;
  select * into e from public.emergency_requests where id = p_id and via_sos for update;
  if not found then perform public.not_allowed(); end if;
  if e.status <> 'pending' then perform public.fail('The hospital has already replied, so this can’t be cancelled here.'); end if;
  update public.emergency_requests set status = 'cancelled', decided_at = now() where id = e.id returning * into e;
  perform public.log_audit(e.patient_id, 'Cancelled emergency', 'emergency', e.id::text, e.reference);
  return e;
end $$;

-- ---------------------------------------------------------------------------
-- 3. Public queue board: signed-out visitors get the board columns only
-- (token, status, doctor, times), not which patient, booking or alert it is.
-- Clients must name columns (select=id,token_code,...) instead of select=*.
-- ---------------------------------------------------------------------------
revoke select on public.queue_entries from anon;
grant select (id, hospital_id, department_id, doctor_id, token_code, queue_type, token_number, sort_key,
  queue_date, status, call_count, checked_in_at, called_at, started_at, completed_at)
  on public.queue_entries to anon;

-- ---------------------------------------------------------------------------
-- 4. Append-only audit log. The only change allowed is the automatic
-- actor_id -> null when a profile is deleted.
-- ---------------------------------------------------------------------------
create or replace function public.audit_log_append_only() returns trigger
language plpgsql as $$
begin
  if tg_op = 'UPDATE' and new.actor_id is null
     and (new.id, new.action, new.entity, new.entity_id, new.detail, new.created_at)
         is not distinct from (old.id, old.action, old.entity, old.entity_id, old.detail, old.created_at) then
    return new;
  end if;
  raise exception using errcode = 'P0001', hint = 'not_allowed', message = 'The audit log can’t be changed or deleted.';
end $$;
drop trigger if exists audit_log_append_only on public.audit_log;
create trigger audit_log_append_only before update or delete on public.audit_log
  for each row execute function public.audit_log_append_only();

-- ---------------------------------------------------------------------------
-- 5. Grants
-- ---------------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon, authenticated;

grant execute on function
  public.today_ng(), public.minutes_now_ng(), public.phone_key(text), public.hhmm_minutes(text), public.lga_ok(text, text),
  public.my_role(), public.my_hospital(), public.is_sysadmin(), public.manages(uuid), public.staff_of(uuid),
  public.patient_visible_to_staff(uuid)
to anon, authenticated;

grant execute on function
  public.submit_sos(text, text, boolean, text, uuid, text, text, text, double precision, double precision, uuid, text),
  public.sos_status(uuid, text), public.cancel_sos(uuid, text), public.phone_available(text)
to anon, authenticated;

grant execute on function
  public.update_my_profile(text, text, text), public.mark_notifications_read(),
  public.set_intake(uuid, boolean), public.update_capacity(uuid, int, int, int, text),
  public.add_hospital(text, text, text, double precision, double precision, text, int, int, int, boolean, text),
  public.set_hospital_lga(uuid, text),
  public.add_department(uuid, text, text), public.save_schedule(jsonb),
  public.book_appointment(uuid, uuid, uuid, date, text, text), public.cancel_appointment(uuid), public.check_in(uuid),
  public.submit_emergency(uuid, text, text, text, double precision, double precision, uuid),
  public.cancel_emergency(uuid), public.accept_emergency(uuid), public.decline_emergency(uuid, text),
  public.call_next(), public.recall_token(uuid), public.start_consult(uuid), public.complete_consult(uuid, text),
  public.flag_absent(uuid)
to authenticated;

grant execute on function public.handle_new_user() to supabase_auth_admin;
grant execute on function public.login_gate(text, text) to service_role;

-- Anything created later in this schema starts private.
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
