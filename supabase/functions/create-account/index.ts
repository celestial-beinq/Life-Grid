// Creates a doctor or hospital staff account. Admin only.
//
// A browser can't create a login for someone else, so this runs with the
// service role:
//   1. Checks the caller's token and that they are an admin (system_admin).
//   2. Creates the Supabase Auth user with the temporary password the admin chose
//      (already confirmed, so no email needs to be sent).
//   3. Calls admin_create_profile, which re-checks every rule and gives the
//      account its role and hospital. If that fails, the Auth user is removed
//      again, so a half-made account is never left behind.
// The new user must choose their own password on first sign-in.
//
// POST (signed in as admin) {
//   email, first_name, last_name, phone_number, password,
//   role: 'doctor' | 'hospital_admin', hospital_id, department_id?, title?
// } -> { id }
import { createClient } from 'npm:@supabase/supabase-js@2';

const env = (k: string) => Deno.env.get(k) ?? '';
const allowed = env('ALLOWED_ORIGINS').split(',').map((s) => s.trim()).filter(Boolean);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function corsFor(req: Request): Record<string, string> {
  const origin = req.headers.get('origin') ?? '';
  const allow = allowed.length === 0 ? '*' : allowed.includes(origin) ? origin : allowed[0];
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Max-Age': '600',
    Vary: 'Origin',
    'Cache-Control': 'no-store',
  };
}

const text = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);

Deno.serve(async (req) => {
  const cors = corsFor(req);
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: cors });
  if (req.method !== 'POST') return reply({ error: 'Use POST.' }, 405);
  if (allowed.length && !allowed.includes(req.headers.get('origin') ?? '')) return reply({ error: 'Not allowed.' }, 403);
  if (Number(req.headers.get('content-length') ?? 0) > 4096) return reply({ error: 'That request is too large.' }, 400);

  const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });

  // 1. Who is asking.
  const jwt = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: who } = await admin.auth.getUser(jwt);
  const callerId = who?.user?.id;
  if (!callerId) return reply({ error: 'Sign in again, then try again.' }, 401);
  const { data: caller, error: lookupError } = await admin.from('profiles').select('role, is_guest, is_active').eq('id', callerId).maybeSingle();
  if (lookupError) {
    console.error('profile lookup failed', lookupError);
    return reply({ error: 'The server can’t read accounts yet. Run the latest SQL files in supabase/migrations (see supabase/README.md) in the SQL Editor, then try again.' }, 500);
  }
  if (caller?.role !== 'system_admin' || caller.is_guest || caller.is_active === false) {
    return reply({ error: 'Only an admin can create doctor and staff accounts.' }, 403);
  }

  // 2. The new login.
  const body = await req.json().catch(() => ({}));
  const email = text(body?.email, 254).toLowerCase();
  const password = String(body?.password ?? '');
  const role = body?.role === 'doctor' ? 'doctor' : body?.role === 'hospital_admin' ? 'hospital_admin' : '';
  if (!EMAIL_RE.test(email)) return reply({ error: 'Enter a valid email address.' }, 400);
  if (password.length < 8 || password.length > 72) return reply({ error: 'Use a temporary password of 8 to 72 characters.' }, 400);
  if (!role) return reply({ error: 'Choose Doctor or Hospital staff.' }, 400);

  const made = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (made.error || !made.data.user) {
    const msg = made.error?.message ?? '';
    if (/already|registered|exists/i.test(msg)) return reply({ error: 'An account with this email already exists.' }, 409);
    if (/password/i.test(msg)) return reply({ error: 'That temporary password isn’t strong enough. Use letters and numbers.' }, 400);
    return reply({ error: 'The account couldn’t be created. Try again in a moment.' }, 500);
  }
  const userId = made.data.user.id;

  // 3. Role, hospital and department, checked again by the database.
  const profile = await admin.rpc('admin_create_profile', {
    p_caller: callerId, p_user: userId, p_email: email,
    p_first_name: text(body?.first_name, 60), p_last_name: text(body?.last_name, 60), p_phone: text(body?.phone_number, 20),
    p_role: role, p_hospital: body?.hospital_id || null, p_department: body?.department_id || null, p_title: text(body?.title, 20) || null,
  });
  if (profile.error) {
    await admin.auth.admin.deleteUser(userId);
    const status = profile.error.hint === 'not_allowed' ? 403 : 400;
    return reply({ error: profile.error.message || 'The account couldn’t be created.' }, status);
  }
  return reply({ id: userId });
});
