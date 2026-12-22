// Resets a doctor's or hospital staff member's password. Admin only.
//
//   1. Checks the caller's token and that they are an admin (system_admin).
//   2. admin_mark_password_reset checks the account is a doctor or staff
//      member (never a patient or another admin), flags it so the person must
//      choose their own password at next sign-in, and writes the audit log.
//   3. Sets the temporary password the admin chose.
// Nobody can read a password, including the admin: only a hash is stored.
//
// POST (signed in as admin) { user_id, password } -> { ok: true }
import { createClient } from 'npm:@supabase/supabase-js@2';

const env = (k: string) => Deno.env.get(k) ?? '';
const allowed = env('ALLOWED_ORIGINS').split(',').map((s) => s.trim()).filter(Boolean);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

Deno.serve(async (req) => {
  const cors = corsFor(req);
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: cors });
  if (req.method !== 'POST') return reply({ error: 'Use POST.' }, 405);
  if (allowed.length && !allowed.includes(req.headers.get('origin') ?? '')) return reply({ error: 'Not allowed.' }, 403);
  if (Number(req.headers.get('content-length') ?? 0) > 1024) return reply({ error: 'That request is too large.' }, 400);

  const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });

  // 1. Who is asking.
  const jwt = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: who } = await admin.auth.getUser(jwt);
  const callerId = who?.user?.id;
  if (!callerId) return reply({ error: 'Sign in again, then try again.' }, 401);
  const { data: caller, error: lookupError } = await admin.from('profiles').select('role, is_guest').eq('id', callerId).maybeSingle();
  if (lookupError) {
    console.error('profile lookup failed', lookupError);
    return reply({ error: 'The server can’t read accounts yet. Run supabase/migrations/20261222000200_service_role_grants.sql in the SQL Editor, then try again.' }, 500);
  }
  if (caller?.role !== 'system_admin' || caller.is_guest) return reply({ error: 'Only an admin can reset passwords.' }, 403);

  const body = await req.json().catch(() => ({}));
  const userId = String(body?.user_id ?? '');
  const password = String(body?.password ?? '');
  if (!UUID_RE.test(userId)) return reply({ error: 'Choose the account to reset.' }, 400);
  if (password.length < 8 || password.length > 72) return reply({ error: 'Use a temporary password of 8 to 72 characters.' }, 400);

  // 2. Doctor or staff only; flag, audit and notify.
  const marked = await admin.rpc('admin_mark_password_reset', { p_caller: callerId, p_user: userId });
  if (marked.error) {
    return reply({ error: marked.error.message || 'That password couldn’t be reset.' }, marked.error.hint === 'not_allowed' ? 403 : 400);
  }

  // 3. The new temporary password.
  const updated = await admin.auth.admin.updateUserById(userId, { password });
  if (updated.error) {
    const msg = updated.error.message ?? '';
    if (/password/i.test(msg)) return reply({ error: 'That temporary password isn’t strong enough. Use letters and numbers.' }, 400);
    return reply({ error: 'The password couldn’t be reset. Try again in a moment.' }, 500);
  }
  return reply({ ok: true });
});
