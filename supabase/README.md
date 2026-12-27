# Life-Grid backend (Supabase)

Postgres tables, Row Level Security, server functions, Realtime and Edge Functions for Life-Grid.

## What's here

| Path | What it does |
| --- | --- |
| `migrations/…_schema.sql` | Tables from the Chapter 3 data dictionary, with constraints. One live booking per doctor slot (FR-03), one open emergency per person, unique daily token numbers. |
| `migrations/…_security.sql` | Row Level Security. The hospital directory is public. Patients see their own records and staff see their own facility. Public views: `staff_directory`, `booked_slots`, `consult_averages`. Realtime publication. |
| `migrations/…_functions.sql` | Every write, as a server function called with `supabase.rpc(...)`: booking, check-in, queue moves, emergencies and referrals, SOS, capacity, departments, schedules. Tables can't be written directly. |
| `migrations/…_hardening.sql` | Rate limits, the SOS private key, a name-free public queue board, an append-only audit log, and private-by-default grants. See [Security](#security). |
| `migrations/…_grants.sql` | Read access for the API roles, table by table. Newer Supabase projects grant nothing on new tables by default; Row Level Security still filters the rows. |
| `migrations/…_queue_board.sql` | The public queue board as a view (`queue_board`) with no patient columns. `queue_entries` itself is readable only by the patient and their facility's staff, and a `queue_board_pulse` table keeps the board live over Realtime without broadcasting queue rows. |
| `migrations/…_staff_accounts.sql` | Lets the admin create doctor and hospital staff accounts (`admin_create_profile`, called only by the `create-account` Edge Function) and makes those people choose their own password at first sign-in. |
| `migrations/…_service_role_grants.sql` | Read access for the Edge Functions' `service_role`, which newer projects don't grant on tables made in the SQL Editor. Without it, `create-account`, `reset-password`, `phone-login` and `notify` can't read accounts. |
| `migrations/…_admin_hardening.sql` | The admin can switch off a doctor's or staff member's access (they're signed out and can't read or change anything; switched-off doctors can't be booked). Admin-set temporary passwords must really be replaced at first sign-in, and a reset signs the person out everywhere. |
| `migrations/…_hospital_lga.sql` | A local government area (LGA) for each hospital: required when the admin registers one, editable in the hospitals list, and a filter on the booking and Hospitals pages. The LGA list is in `lga_ok` and `src/app/core/lga.ts`. |
| `migrations/…_bed_updates.sql` | Records when staff last updated or confirmed each hospital's bed count (shown to the admin, with a warning after 12 hours), and adds `adjust_beds` for the one-tap bed buttons on the triage desk. |
| `migrations/…_ogun_state.sql` | Adds Ogun State (listed as "Ogun" beside the three cities) and its 20 LGAs to the LGA check. |
| `migrations/…_admin_edits.sql` | The admin can edit any detail of a listed hospital, and a doctor's or staff member's name, title, phone, hospital and department (not the sign-in email). A doctor with upcoming bookings or patients in today's queue can't be moved. |
| `migrations/…_delete_hospital.sql` | The admin can delete a hospital, with its departments. Refused while it has staff accounts or any patient records, so those are never lost. |
| `seed.sql` | Starting data: 3 hospitals with departments, and the admin account, linked by email to a user you create in Supabase Auth. Optional patient, doctor and staff test accounts are linked too if you created them. No sample activity and no passwords. |
| `reset.sql` | Removes every Life-Grid table, view, type and function so the setup can run again from scratch. Keeps the users in Authentication. Permanent; run it in the SQL Editor, then `setup-all.sql`, then `seed.sql`. |
| `clear-sample-activity.sql` | Empties the dashboards after testing: deletes every appointment, queue token, emergency, note, notification and audit entry, and SOS guest records. Keeps hospitals, departments, schedules and accounts. Permanent; run it in the SQL Editor. |
| `functions/notify` | Sends notifications by SMS (Termii) and email (Resend). |
| `functions/create-account` | Admin only: creates a doctor or hospital staff login with a temporary password, then gives it its role and hospital. |
| `functions/reset-password` | Admin only: gives a doctor or hospital staff member a new temporary password. |
| `functions/phone-login` | Signs in with a phone number and password without exposing anyone's email. |

## Set up a project

1. Create a project at [supabase.com](https://supabase.com).
2. Open **SQL Editor** and run these files in order, each as a new query (or run steps 1–14 at once from `supabase/setup-all.sql`, made by `npm run db:bundle`). If the editor says the query is too long to save, run it anyway: only the saved copy is skipped.
   1. `migrations/20261218000100_schema.sql`
   2. `migrations/20261218000200_security.sql`
   3. `migrations/20261218000300_functions.sql`
   4. `migrations/20261218000400_hardening.sql`
   5. `migrations/20261218000500_grants.sql`
   6. `migrations/20261221000100_queue_board.sql`
   7. `migrations/20261222000100_staff_accounts.sql`
   8. `migrations/20261222000200_service_role_grants.sql`
   9. `migrations/20261226000100_admin_hardening.sql`
   10. `migrations/20261227000100_hospital_lga.sql`
   11. `migrations/20261227000200_ogun_state.sql`
   12. `migrations/20261227000300_bed_updates.sql`
   13. `migrations/20261227000400_admin_edits.sql`
   14. `migrations/20261227000500_delete_hospital.sql`
3. Open **Authentication → Users → Add user → Create new user** and create the **admin** user, `admin@lifegrid.ng`, with a password of your own. Tick **Auto Confirm User**. No password is stored anywhere in this repository. To use another email, change it in the `seed_accounts` list in `seed.sql` first.
4. In **SQL Editor**, run `seed.sql`. It adds 3 hospitals and their departments and makes that user the admin. It stops with a message if the admin user is missing. It empties the Life-Grid tables first, so run it only when starting fresh.

   Optional test accounts: create `patient@lifegrid.ng`, `doctor@lifegrid.ng` or `triage@lifegrid.ng` the same way before running `seed.sql`, and it links them as a patient, a doctor and hospital staff. Otherwise make them in the app (step 6).
5. Deploy the `create-account` and `reset-password` Edge Functions (see [Edge Functions](#edge-functions)), so the admin can add doctors and staff and reset their passwords.
6. Accounts from now on:

   | Role | Who creates it |
   | --- | --- |
   | Admin | You, in the Supabase dashboard (step 3) |
   | Doctor | The admin: **Users → Add doctor or staff** in the app |
   | Hospital staff | The admin, the same way |
   | Patient | The patient, on **Create account** |

   The admin picks a temporary password and gives it to the person. They must choose their own the first time they sign in.

   If a doctor or staff member forgets their password, the admin uses **Reset password** on their row in **Users** to give them a new temporary one. Nobody can see a password, the admin included: Supabase stores only a hash.
7. Work through the [dashboard checklist](#dashboard-checklist) below.

## Edge Functions

These steps use the [Supabase CLI](https://supabase.com/docs/guides/cli):

```sh
npx supabase login
npx supabase link --project-ref <your-project-ref>
npx supabase functions deploy create-account   # needed for the admin to add doctors and staff
npx supabase functions deploy reset-password   # needed for the admin to reset their passwords
npx supabase functions deploy notify
npx supabase functions deploy phone-login
npx supabase secrets set NOTIFY_WEBHOOK_SECRET=<a random string of 32+ characters>
# when you have accounts:
npx supabase secrets set TERMII_API_KEY=... TERMII_SENDER_ID=... RESEND_API_KEY=... RESEND_FROM="Life-Grid <alerts@yourdomain>"
```

Then go to **Database → Webhooks → Create a new hook** and set:
- **Table:** `notifications`
- **Events:** Insert
- **Type:** Supabase Edge Function, `notify`
- **HTTP header:** `x-webhook-secret` set to the same secret

Without SMS or email keys, notifications still appear in the app's inbox.

## Security

### What the database enforces

- **The browser holds only the public anon key.** Reads are filtered by Row Level Security; tables can't be written directly. Every change goes through a `security definer` function that checks who is asking (`require_actor`, `require_manager`, mirroring `src/app/core/services/policy.ts`), validates its input and runs in one transaction. Internal helpers can't be called from the API, and anything added to the schema later starts private.
- **Rate limits** (per connection IP and per account) answer with error hint `rate_limited`:

  | Action | Limit |
  | --- | --- |
  | Public SOS | 5 an hour per phone number, 10 an hour per connection |
  | Emergency request (signed in) | 6 an hour per account |
  | Booking | 10 an hour per account, plus the 5-upcoming cap |
  | Phone-number check on the register form | 20 per 10 minutes per connection |
  | Phone sign-in | 8 per phone and 30 per connection per 15 minutes |

- **SOS alerts have two levels of access.** `submit_sos` returns `{ request, key }`. The app keeps `key` on the phone that raised the alert and never puts it in the link or QR code. With the key, `sos_status(id, key)` shows everything and `cancel_sos(id, key)` and re-routing work. With only the link, a relative sees the status, hospital, referral chain and token, but the phone is masked (`0809 *** **12`), the last name is an initial, symptoms and landmark are hidden, and the location is rounded to about 1 km. A duplicate alert returns only the reference, not the id.
- **The public queue board** shows tokens, status, doctor and times. Signed-out visitors can't read which patient, booking or alert a token belongs to. They must name columns in their queries instead of using `select=*`.
- **The audit log is append-only.** No role can edit or delete it, including the database owner.
- **No password is stored in the repository.** You create the admin in Supabase Auth with your own password; `seed.sql` only links accounts by email.
- **Only the admin can create doctor and staff accounts.** `create-account` checks the caller's token and admin role, and `admin_create_profile` checks again and can only be called with the service role. Patients can only ever sign up as patients. Accounts made by the admin must replace the temporary password before any page opens.

### What the Edge Functions do

- `create-account` verifies the caller's token and admin role before creating anything, and removes the new login again if the profile can't be created.
- `reset-password` verifies the caller's token and admin role, and `admin_mark_password_reset` refuses anything but doctor and staff accounts. Every reset is in the audit log, and the person must choose their own password at next sign-in.
- `phone-login` counts every attempt with `login_gate` before looking anything up. Every reply takes at least 0.9 s and uses one generic error, so it doesn't reveal which phone numbers have accounts. Set `ALLOWED_ORIGINS` to your site's address so only your site can call it from a browser.
- `notify` checks the webhook secret in constant time and won't run with a secret shorter than 32 characters. It re-reads the notification from the database instead of trusting the request body.

### Dashboard checklist

Do these in your Supabase project; they can't be set from SQL:

1. **Never share the `service_role` key or database password.** They bypass every rule above. Only Edge Functions get them, and Supabase provides them automatically.
2. **Authentication → Sign In / Providers → Email:** turn **Confirm email** on for real use. Turn it off only for a classroom demo.
3. **Authentication → Policies (Passwords):** set the minimum length to 8 and require letters and digits. Turn on **leaked password protection** if your plan has it.
4. **Authentication → Rate Limits:** phone sign-ins all reach Auth from the `phone-login` function's address, so raise **sign-ins per 5 minutes** to about 150. `login_gate` already limits each person and connection.
5. **Authentication → URL Configuration:** set **Site URL** to your deployed address, and list only your own addresses under **Redirect URLs**. Patients' "Forgot password" links open `/reset-password`, so add `http://localhost:4200/reset-password` and `https://<your-domain>/reset-password` there. Under **Emails → Reset Password** the default template works; links expire after an hour (**Auth → Providers → Email → Email OTP Expiration**).
6. **Secrets:** `npx supabase secrets set NOTIFY_WEBHOOK_SECRET=$(openssl rand -hex 32) ALLOWED_ORIGINS=https://your-site.example`.
7. **Your Supabase account:** turn on two-factor authentication.
8. **Advisors → Security Advisor:** run it after the migrations. It flags the three public views (`staff_directory`, `booked_slots`, `consult_averages`) as "security definer views". That is deliberate: they expose only the listed columns.
9. **Deploying the app:** set `SUPABASE_URL` on the Node server so its Content-Security-Policy lets the browser reach your project and nothing else.
