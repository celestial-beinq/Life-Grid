-- Public queue board without leaking who is in the queue.
--
-- Before: the policy "today's queue is public" let every role read today's
-- queue_entries rows. Signed-out visitors were limited to board columns by a
-- column grant, but signed-in users hold a full-table grant, so any account
-- could read patient_id, appointment_id and emergency_id for every queue in
-- every hospital. Realtime also pushed those full rows to subscribers.
--
-- After:
--   * queue_board: a view with the board columns only, readable by everyone.
--   * queue_entries: only the patient's own rows and their facility's rows
--     for staff (the existing per-person policies).
--   * queue_board_pulse: one row per hospital per day, bumped by a trigger on
--     every queue change and published to Realtime, so the board stays live
--     without broadcasting queue rows.
--
-- Safe to run more than once.

-- 1. Board view (runs as its owner, like staff_directory, so it can show
--    everyone's tokens while exposing no patient columns).
create or replace view public.queue_board as
  select id, hospital_id, department_id, doctor_id, token_code, queue_type, token_number, sort_key,
         queue_date, status, call_count, checked_in_at, called_at, started_at, completed_at
  from public.queue_entries
  where queue_date = public.today_ng();

-- 2. Close the table to everyone but the patient and the facility's staff.
drop policy if exists "today's queue is public" on public.queue_entries;
revoke select on public.queue_entries from anon;

-- 3. Live updates without row contents.
create table if not exists public.queue_board_pulse (
  hospital_id uuid not null references public.hospitals (id) on delete cascade,
  queue_date date not null,
  changed_at timestamptz not null default now(),
  primary key (hospital_id, queue_date)
);
alter table public.queue_board_pulse enable row level security;
drop policy if exists "pulse is public" on public.queue_board_pulse;
create policy "pulse is public" on public.queue_board_pulse for select using (true);

create or replace function public.bump_queue_board() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  r public.queue_entries := coalesce(new, old);
begin
  insert into public.queue_board_pulse (hospital_id, queue_date, changed_at)
  values (r.hospital_id, r.queue_date, now())
  on conflict (hospital_id, queue_date) do update set changed_at = excluded.changed_at;
  return null;
end $$;
revoke execute on function public.bump_queue_board() from public, anon, authenticated;

drop trigger if exists bump_queue_board on public.queue_entries;
create trigger bump_queue_board after insert or update or delete on public.queue_entries
  for each row execute function public.bump_queue_board();

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'queue_board_pulse'
  ) then
    alter publication supabase_realtime add table public.queue_board_pulse;
  end if;
end $$;

-- 4. Grants: read-only, board and pulse for everyone. No writes are granted;
--    only the trigger above writes the pulse.
revoke all on public.queue_board, public.queue_board_pulse from anon, authenticated;
grant select on public.queue_board, public.queue_board_pulse to anon, authenticated;

notify pgrst, 'reload schema';
