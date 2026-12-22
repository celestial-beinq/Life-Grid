-- Read access for the Edge Functions. Run after 20261222000100_staff_accounts.sql.
-- Safe to run more than once.
--
-- Edge Functions use the service_role key. Newer Supabase projects don't grant
-- it access to tables created in the SQL Editor, so create-account,
-- reset-password, phone-login and notify couldn't read profiles or
-- notifications ("permission denied"), and treated every caller as unknown.
-- service_role never reaches a browser; Supabase gives it only to Edge Functions.
-- Writes still go through the security-definer functions.

grant usage on schema public to service_role;
grant select on all tables in schema public to service_role;

-- Tables added later can be read by the Edge Functions too.
alter default privileges in schema public grant select on tables to service_role;

notify pgrst, 'reload schema';
