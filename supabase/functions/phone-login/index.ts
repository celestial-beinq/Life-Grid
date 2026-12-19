// Sign in with a phone number + password.
//
// Supabase Auth signs in by email, and the app also lets people type their
// phone. Looking the email up in the browser would let anyone read emails by
// phone number, so the lookup and the sign-in both happen here, and only a
// session (or one generic error) goes back.
//
// Protections:
//   * login_gate (database) caps attempts per phone and per connection, so
//     passwords can't be guessed at speed.
//   * Every answer takes at least MIN_MS, so response time doesn't reveal
//     whether a phone number has an account.
//   * Only the origins in ALLOWED_ORIGINS (comma-separated secret) may call it
//     from a browser. Unset = any origin, for local testing.
//
// POST { "phone": "0803 123 4567", "password": "..." } -> { access_token, refresh_token }
import { createClient } from 'npm:@supabase/supabase-js@2';

const NO_MATCH = 'Those details don’t match an account. Check them and try again.';
const TOO_MANY = 'Too many sign-in attempts. Wait 15 minutes, then try again.';
const MIN_MS = 900;
const env = (k: string) => Deno.env.get(k) ?? '';
const allowed = env('ALLOWED_ORIGINS').split(',').map((s) => s.trim()).filter(Boolean);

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

function clientIp(req: Request): string {
  return (req.headers.get('cf-connecting-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0] ?? req.headers.get('x-real-ip') ?? '').trim();
}

Deno.serve(async (req) => {
  const cors = corsFor(req);
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return Response.json({ error: 'Use POST.' }, { status: 405, headers: cors });
  if (allowed.length && !allowed.includes(req.headers.get('origin') ?? '')) {
    return Response.json({ error: 'Not allowed.' }, { status: 403, headers: cors });
  }

  const started = Date.now();
  const reply = async (body: unknown, status = 200) => {
    const wait = MIN_MS - (Date.now() - started);
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    return Response.json(body, { status, headers: cors });
  };

  if (Number(req.headers.get('content-length') ?? 0) > 2048) return reply({ error: NO_MATCH }, 400);
  const body = await req.json().catch(() => ({}));
  const phone = String(body?.phone ?? '').slice(0, 32);
  const password = String(body?.password ?? '').slice(0, 128);
  const key = phone.replace(/\D/g, '').replace(/^234/, '0');
  if (key.length < 10 || key.length > 14 || !password) return reply({ error: NO_MATCH }, 400);

  const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });

  // Count this attempt before looking anything up.
  const gate = await admin.rpc('login_gate', { p_phone_key: key, p_ip: clientIp(req) });
  if (gate.error) return reply({ error: gate.error.hint === 'rate_limited' ? TOO_MANY : NO_MATCH }, gate.error.hint === 'rate_limited' ? 429 : 400);

  const { data: person } = await admin.from('profiles').select('email').eq('phone_key', key).eq('is_guest', false).maybeSingle();
  if (!person?.email) return reply({ error: NO_MATCH }, 400);

  const pub = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), { auth: { persistSession: false } });
  const { data, error } = await pub.auth.signInWithPassword({ email: person.email, password });
  if (error || !data.session) {
    return reply({ error: error?.status === 429 ? TOO_MANY : NO_MATCH }, error?.status === 429 ? 429 : 400);
  }
  return reply({ access_token: data.session.access_token, refresh_token: data.session.refresh_token });
});
