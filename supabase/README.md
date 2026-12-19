# Life-Grid backend (Supabase)

Postgres tables, Row Level Security, server functions, Realtime and Edge Functions for Life-Grid.

## What's here

| Path | What it does |
| --- | --- |
| `migrations/…_schema.sql` | Tables from the Chapter 3 data dictionary, with constraints. One live booking per doctor slot (FR-03), one open emergency per person, unique daily token numbers. |
| `migrations/…_security.sql` | Row Level Security. The hospital directory and today's queue board are public. Patients see their own records and staff see their own facility. Public views: `staff_directory`, `booked_slots`, `consult_averages`. Realtime publication. |
| `migrations/…_functions.sql` | Every write, as a server function called with `supabase.rpc(...)`: booking, check-in, queue moves, emergencies and referrals, SOS, capacity, departments, schedules. Tables can't be written directly. |
| `seed.sql` | Demo data (17 hospitals, 84 accounts, today's live queue). Generated; rebuild with `npm run db:seed-sql`. |
| `functions/notify` | Sends notifications by SMS (Termii) and email (Resend). |
| `functions/phone-login` | Signs in with a phone number and password without exposing anyone's email. |

## Set up a project

1. Create a project at [supabase.com](https://supabase.com).
2. Open **SQL Editor** and run these files in order, each as a new query:
   1. `migrations/20261218000100_schema.sql`
   2. `migrations/20261218000200_security.sql`
   3. `migrations/20261218000300_functions.sql`
   4. `seed.sql`. Run `npm run db:seed-sql` first so "today" in the demo is today. This empties the Life-Grid tables, so only use it on a demo project.
3. Go to **Authentication → Sign In / Providers → Email** and turn off **Confirm email** for the demo, so new sign-ups can log in straight away.
4. Every demo account uses the password `demo1234`:

   | Role | Email |
   | --- | --- |
   | Patient | patient@lifegrid.ng |
   | Doctor | doctor@lifegrid.ng |
   | Hospital admin | triage@lifegrid.ng |
   | System admin | admin@lifegrid.ng |

## Edge Functions (optional until you want SMS/email)

These steps use the [Supabase CLI](https://supabase.com/docs/guides/cli):

```sh
npx supabase login
npx supabase link --project-ref <your-project-ref>
npx supabase functions deploy notify
npx supabase functions deploy phone-login
npx supabase secrets set NOTIFY_WEBHOOK_SECRET=<any long random string>
# when you have accounts:
npx supabase secrets set TERMII_API_KEY=... TERMII_SENDER_ID=... RESEND_API_KEY=... RESEND_FROM="Life-Grid <alerts@yourdomain>"
```

Then go to **Database → Webhooks → Create a new hook** and set:
- **Table:** `notifications`
- **Events:** Insert
- **Type:** Supabase Edge Function, `notify`
- **HTTP header:** `x-webhook-secret` set to the same secret

Without SMS or email keys, notifications still appear in the app's inbox.

## Security model in one paragraph

The browser only holds the public anon key. Reads are filtered by RLS. Every change goes through a `security definer` function that checks who is asking: `require_actor` and `require_manager` mirror `src/app/core/services/policy.ts`. Each function also re-validates its input and runs in one transaction. Internal helpers can't be called from the API. The public SOS button works without an account, but it is capped at 5 alerts per phone number per hour. Anyone with an alert's link (its id, a random UUID, which is also what the QR code holds) can follow that alert.
