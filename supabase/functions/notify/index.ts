// Sends a Life-Grid notification out by SMS (Termii) and email (Resend).
//
// Triggered by a Database Webhook on INSERT into public.notifications; the
// in-app copy is the row itself. Each channel is skipped quietly when its API
// key isn't set, so the app works before SMS/email accounts exist.
//
// Secrets (supabase secrets set ...):
//   NOTIFY_WEBHOOK_SECRET  shared with the webhook's x-webhook-secret header (required)
//   TERMII_API_KEY, TERMII_SENDER_ID   SMS, optional
//   RESEND_API_KEY, RESEND_FROM        email, optional (RESEND_FROM like "Life-Grid <alerts@yourdomain>")
import { createClient } from 'npm:@supabase/supabase-js@2';

interface NotificationRow {
  id: string;
  user_id: string;
  title: string;
  body: string;
  channels: string[];
}

const env = (k: string) => Deno.env.get(k) ?? '';

/** 0803 123 4567 / +234 803 123 4567 -> 2348031234567 (Termii's format). */
function toIntl(phone: string): string | null {
  const digits = phone.replace(/\D/g, '');
  if (digits.startsWith('234') && digits.length === 13) return digits;
  if (digits.startsWith('0') && digits.length === 11) return '234' + digits.slice(1);
  return null;
}

async function sendSms(to: string, text: string): Promise<string> {
  const res = await fetch('https://api.ng.termii.com/api/sms/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ api_key: env('TERMII_API_KEY'), to, from: env('TERMII_SENDER_ID') || 'LifeGrid', sms: text, type: 'plain', channel: 'generic' }),
  });
  return res.ok ? 'sent' : `failed (${res.status})`;
}

async function sendEmail(to: string, subject: string, text: string): Promise<string> {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env('RESEND_API_KEY')}` },
    body: JSON.stringify({ from: env('RESEND_FROM'), to, subject, text }),
  });
  return res.ok ? 'sent' : `failed (${res.status})`;
}

/** Compares secrets in constant time, so timing can't leak how much of a guess was right. */
function sameSecret(given: string, expected: string): boolean {
  const a = new TextEncoder().encode(given);
  const b = new TextEncoder().encode(expected);
  let diff = a.length ^ b.length;
  for (let i = 0; i < b.length; i++) diff |= (a[i] ?? 0) ^ b[i];
  return diff === 0;
}

Deno.serve(async (req) => {
  const secret = env('NOTIFY_WEBHOOK_SECRET');
  // A short secret is as bad as none: refuse to run until a real one is set.
  if (secret.length < 32 || req.method !== 'POST' || !sameSecret(req.headers.get('x-webhook-secret') ?? '', secret)) {
    return new Response('Forbidden', { status: 403 });
  }
  if (Number(req.headers.get('content-length') ?? 0) > 16_384) return new Response('Too large', { status: 413 });

  const payload = await req.json().catch(() => null);
  const n = payload?.record as NotificationRow | undefined;
  if (payload?.type !== 'INSERT' || payload?.table !== 'notifications' || !n?.user_id || !Array.isArray(n.channels)) {
    return Response.json({ skipped: 'not a new notification' });
  }

  // Send only what the database actually holds, not what the request claims.
  const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
  const { data: stored } = await admin.from('notifications').select('id, user_id, title, body, channels').eq('id', n.id).maybeSingle();
  if (!stored || stored.user_id !== n.user_id) return Response.json({ skipped: 'no such notification' });
  Object.assign(n, stored);

  const { data: person } = await admin.from('profiles').select('email, phone_number').eq('id', n.user_id).maybeSingle();
  if (!person) return Response.json({ skipped: 'no such person' });

  const result: Record<string, string> = {};
  if (n.channels.includes('sms')) {
    const to = toIntl(person.phone_number);
    result.sms = !env('TERMII_API_KEY') ? 'not configured' : !to ? 'no valid phone' : await sendSms(to, `${n.title}. ${n.body}`.slice(0, 480));
  }
  if (n.channels.includes('email')) {
    result.email = !env('RESEND_API_KEY') || !env('RESEND_FROM') ? 'not configured' : !person.email ? 'no email' : await sendEmail(person.email, n.title, n.body);
  }
  return Response.json(result);
});
