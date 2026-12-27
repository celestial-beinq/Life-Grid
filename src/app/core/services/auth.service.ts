import { Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { filter, firstValueFrom } from 'rxjs';
import { isPlatformBrowser } from '@angular/common';
import { Router } from '@angular/router';
import { DbService } from './db.service';
import { Profile, ROLE_HOME } from '../models';
import { SupabaseService, setRemember, toAppError } from './supabase.service';
import { RateLimitedError } from '../errors';

const NO_MATCH = 'Those details don’t match an account. Check them and try again.';

/** Upper bounds on what the forms send. */
export const LIMITS = { name: 60, email: 254, password: 128, identifier: 254 } as const;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_RE = /^\+?[0-9\s-]{10,16}$/;

/** Comparable form of a Nigerian phone number: digits only, +234 → 0. */
export function phoneKey(s: string): string {
  return s.replace(/\D/g, '').replace(/^234/, '0');
}

/** The most common leaked passwords that still pass an 8-character minimum. */
const WEAK_PASSWORDS = new Set([
  'password', 'password1', 'password123', '12345678', '123456789', '1234567890', '87654321',
  'qwertyuiop', 'qwerty123', 'iloveyou', 'abcd1234', '11111111', '00000000', 'letmein1',
  'welcome1', 'admin123', 'passw0rd', 'football', 'baseball', 'sunshine', 'princess',
  'lifegrid',
]);

export interface RegisterInput {
  first_name: string;
  last_name: string;
  email: string;
  phone_number: string;
  password: string;
  account_type?: 'self' | 'caregiver';
}

/** A doctor or hospital staff account, created by an admin. */
export interface StaffInput {
  first_name: string;
  last_name: string;
  email: string;
  phone_number: string;
  /** Temporary: the person replaces it on first sign-in. */
  password: string;
  role: 'doctor' | 'hospital_admin';
  hospital_id: string;
  department_id?: string;
  title?: string;
}

/**
 * A strong random temporary password, like "k7Qm-x4Rt-p9Lw", for the admin to
 * hand over. No look-alike characters (0/O, 1/l/I).
 */
export function tempPassword(): string {
  const chars = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint32Array(12);
  crypto.getRandomValues(bytes);
  const s = Array.from(bytes, (b) => chars[b % chars.length]).join('');
  return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8)}`;
}

/** Why a password won't do, or null when it's fine. */
export function passwordProblem(pw: string, email = ''): string | null {
  const name = email.trim().toLowerCase().split('@')[0];
  if (pw.length < 8) return 'Use a password of at least 8 characters.';
  if (pw.length > 72) return 'Use a password of at most 72 characters.';
  if (/^(.)\1+$/.test(pw) || WEAK_PASSWORDS.has(pw.toLowerCase())) {
    return 'That password is too easy to guess. Try a longer phrase or mix in numbers and symbols.';
  }
  if (name.length >= 4 && pw.toLowerCase().includes(name)) {
    return 'Don’t use your email name in your password. Pick something only you would know.';
  }
  return null;
}

/** The reason in a Supabase email link that failed, e.g. "#error_code=otp_expired". */
function linkError(): string | null {
  const params = new URLSearchParams(location.hash.replace(/^#/, '') + '&' + location.search.replace(/^\?/, ''));
  const code = params.get('error_code') ?? params.get('error');
  if (!code) return null;
  return code === 'otp_expired'
    ? 'This reset link has expired or was already used. Ask for a new one below.'
    : 'This reset link didn’t work. Ask for a new one below.';
}

/** Sign-in, registration and the current user, through Supabase Auth. */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly db = inject(DbService);
  private readonly supa = inject(SupabaseService);
  private readonly router = inject(Router);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  /** Undefined until the stored session has been read. */
  private readonly sessionId = signal<string | null | undefined>(this.db.remote ? undefined : null);

  /**
   * True once we know who is signed in and their own data has loaded.
   * Guards wait for this so a page reload doesn't bounce people to the login page.
   */
  readonly ready = computed(() => {
    if (!this.db.remote) return true; // no project configured: nobody can sign in
    if (!this.browser) return true; // server render: treat as signed out
    const id = this.sessionId();
    return id !== undefined && this.db.loadedFor() === id;
  });
  private readonly ready$ = toObservable(this.ready);

  /**
   * True after someone opens the link from a "Forgot password" email: they are
   * signed in by that link and may set a new password on /reset-password.
   * Read from the URL at start-up, because the Supabase client removes the
   * link's tokens from the address bar as soon as it has used them.
   */
  readonly recovering = signal(this.browser && /(^|[#&?])type=recovery(&|$)/.test(location.hash + location.search));
  /** Why a reset link didn't work (expired or already used), from the link itself. */
  readonly recoveryError = signal<string | null>(this.browser ? linkError() : null);

  constructor() {
    this.supa
      .load()
      .then((client) =>
        client?.auth.onAuthStateChange((event, session) => {
          if (event === 'PASSWORD_RECOVERY') {
            this.recovering.set(true);
            // The link may land elsewhere (e.g. the Site URL); the new password is chosen here.
            if (location.pathname !== '/reset-password') setTimeout(() => this.router.navigateByUrl('/reset-password'));
          }
          if (event === 'SIGNED_OUT') this.recovering.set(false);
          this.sessionId.set(session?.user.id ?? null);
        }),
      )
      .catch(() => this.sessionId.set(null)); // library couldn't load (offline): treat as signed out
  }

  /** Resolves when `ready` is true. */
  whenReady(): Promise<boolean> {
    return firstValueFrom(this.ready$.pipe(filter(Boolean)));
  }

  readonly user = computed<Profile | null>(() => {
    const id = this.sessionId();
    return id ? (this.db.profiles().find((p) => p.id === id) ?? null) : null;
  });
  /** A switched-off account counts as signed out everywhere in the app. */
  readonly isSignedIn = computed(() => { const u = this.user(); return u !== null && u.is_active !== false; });

  /** Sign in with an email address or a phone number. */
  async signIn(identifier: string, password: string, remember = true): Promise<Profile> {
    if (identifier.length > LIMITS.identifier || password.length > LIMITS.password) throw new Error(NO_MATCH);
    const id = identifier.trim().toLowerCase();
    const client = await this.supa.db();
    setRemember(remember);
    if (EMAIL_RE.test(id)) {
      const { error } = await client.auth.signInWithPassword({ email: id, password });
      if (error) {
        if (error.status === 429) throw new RateLimitedError('Too many attempts. Wait a few minutes, then try again.');
        if (/confirm/i.test(error.message)) throw new Error('Confirm your email first: open the link we sent you, then sign in.');
        if (error.status === 400) throw new Error(NO_MATCH);
        throw toAppError(error);
      }
    } else {
      if (phoneKey(id).length < 10) throw new Error(NO_MATCH);
      const { data, error } = await client.functions.invoke<{ access_token: string; refresh_token: string }>('phone-login', {
        body: { phone: id, password },
      });
      if (error || !data?.access_token) {
        const res = (error as { context?: Response } | null)?.context;
        if (res instanceof Response && res.status !== 404) {
          const body = (await res.json().catch(() => ({}))) as { error?: string };
          throw res.status === 429 ? new RateLimitedError(body.error ?? 'Too many attempts.') : new Error(body.error ?? NO_MATCH);
        }
        throw new Error('Phone sign-in isn’t switched on yet. Sign in with your email address instead.');
      }
      const set = await client.auth.setSession({ access_token: data.access_token, refresh_token: data.refresh_token });
      if (set.error) throw toAppError(set.error);
    }
    const { data: user } = await client.auth.getUser();
    if (user.user) this.sessionId.set(user.user.id);
    await this.db.refresh();
    const profile = this.user();
    if (!profile) {
      await client.auth.signOut();
      throw new Error('This account has no Life-Grid profile yet. Contact the hospital administrator.');
    }
    if (profile.is_active === false) {
      await client.auth.signOut();
      this.sessionId.set(null);
      throw new Error('This account has been switched off. Contact your administrator.');
    }
    return profile;
  }

  /**
   * Creates a patient account. Returns null when Supabase needs the person to
   * confirm their email before they can sign in.
   */
  async register(input: RegisterInput): Promise<Profile | null> {
    this.checkRegistration(input);
    const email = input.email.trim().toLowerCase();
    const free = await this.supa.rpc<boolean>('phone_available', { p_phone: input.phone_number.trim() });
    if (!free) throw new Error('This phone number is already linked to an account. Sign in instead.');
    setRemember(true);
    const { data, error } = await (await this.supa.db()).auth.signUp({
      email,
      password: input.password,
      options: {
        data: {
          first_name: input.first_name.trim(),
          last_name: input.last_name.trim(),
          phone_number: input.phone_number.trim(),
          account_type: input.account_type ?? 'self',
        },
      },
    });
    if (error) {
      if (/already registered|already exists/i.test(error.message)) throw new Error('An account with this email already exists. Sign in instead.');
      if (error.status === 429) throw new RateLimitedError('Too many sign-ups from this connection. Wait a while, then try again.');
      if (/password/i.test(error.message)) throw new Error('That password isn’t strong enough. Use at least 8 characters with letters and numbers.');
      if (/database error/i.test(error.message)) throw new Error('This phone number or email is already in use. Sign in instead.');
      throw toAppError(error);
    }
    if (!data.session) return null;
    this.sessionId.set(data.session.user.id);
    await this.db.refresh();
    return this.user();
  }

  /** Checked before sending, so people get instant, specific feedback. */
  private checkRegistration(input: RegisterInput): void {
    const email = input.email.trim().toLowerCase();
    const first = input.first_name.trim();
    const last = input.last_name.trim();
    if (!first || !last) throw new Error('Enter your first and last name.');
    if (first.length > LIMITS.name || last.length > LIMITS.name) throw new Error(`Keep each name under ${LIMITS.name} characters.`);
    if (email.length > LIMITS.email || !EMAIL_RE.test(email)) throw new Error('Enter a valid email address.');
    if (!PHONE_RE.test(input.phone_number.trim())) throw new Error('Enter a valid phone number, like 0803 123 4567.');
    const problem = passwordProblem(input.password ?? '', email);
    if (problem) throw new Error(problem);
  }

  /**
   * Admin only: creates a doctor or hospital staff login through the
   * create-account Edge Function, which re-checks that the caller is an admin.
   */
  async createStaffAccount(input: StaffInput): Promise<void> {
    const email = input.email.trim().toLowerCase();
    if (!input.first_name.trim() || !input.last_name.trim()) throw new Error('Enter their first and last name.');
    if (email.length > LIMITS.email || !EMAIL_RE.test(email)) throw new Error('Enter a valid email address.');
    if (!PHONE_RE.test(input.phone_number.trim())) throw new Error('Enter a valid phone number, like 0803 123 4567.');
    if (!input.hospital_id) throw new Error('Choose the hospital this account works at.');
    if (input.role === 'doctor' && !input.department_id) throw new Error('Choose the doctor’s department.');
    const problem = passwordProblem(input.password ?? '', email);
    if (problem) throw new Error(problem.startsWith('Don’t use') ? 'Don’t use their email name in the temporary password.' : problem);

    const client = await this.supa.db();
    const { error } = await client.functions.invoke('create-account', {
      body: { ...input, email, first_name: input.first_name.trim(), last_name: input.last_name.trim(), phone_number: input.phone_number.trim() },
    });
    if (error) {
      const res = (error as { context?: Response }).context;
      if (res instanceof Response && res.status !== 404) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? 'The account couldn’t be created. Try again in a moment.');
      }
      throw new Error('Account creation isn’t switched on yet. Deploy the create-account Edge Function (see supabase/README.md).');
    }
    await this.db.refresh();
  }

  /**
   * Admin only: gives a doctor or staff member a new temporary password through
   * the reset-password Edge Function. They must choose their own at next sign-in.
   */
  async resetStaffPassword(userId: string, email: string, password: string): Promise<void> {
    const problem = passwordProblem(password ?? '', email);
    if (problem) throw new Error(problem.startsWith('Don’t use') ? 'Don’t use their email name in the temporary password.' : problem);
    const client = await this.supa.db();
    const { error } = await client.functions.invoke('reset-password', { body: { user_id: userId, password } });
    if (error) {
      const res = (error as { context?: Response }).context;
      if (res instanceof Response && res.status !== 404) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? 'The password couldn’t be reset. Try again in a moment.');
      }
      throw new Error('Password reset isn’t switched on yet. Deploy the reset-password Edge Function (see supabase/README.md).');
    }
    await this.db.refresh();
  }

  /** Admin only: corrects a doctor's or staff member's details (not their email, which is the sign-in). */
  async updateStaff(
    userId: string,
    patch: { first_name: string; last_name: string; phone_number: string; title?: string; hospital_id: string; department_id?: string },
  ): Promise<void> {
    if (!patch.first_name.trim() || !patch.last_name.trim()) throw new Error('Enter their first and last name.');
    if (!PHONE_RE.test(patch.phone_number.trim())) throw new Error('Enter a valid phone number, like 0803 123 4567.');
    if (!patch.hospital_id) throw new Error('Choose the hospital this account works at.');
    await this.supa.rpc('admin_update_staff', {
      p_user: userId, p_first_name: patch.first_name.trim(), p_last_name: patch.last_name.trim(),
      p_phone: patch.phone_number.trim(), p_title: patch.title?.trim() || null,
      p_hospital: patch.hospital_id, p_department: patch.department_id || null,
    });
    await this.db.refresh();
  }

  /** Admin only: switches a doctor's or staff member's access off or back on. */
  async setAccountActive(userId: string, active: boolean): Promise<void> {
    await this.supa.rpc('set_account_active', { p_user: userId, p_active: active });
    await this.db.refresh();
  }

  /**
   * Replaces the signed-in person's password. Settings passes the current one,
   * which is checked first, so an unattended screen can't be used to take over
   * the account. First sign-in (temporary password) doesn't.
   */
  async changePassword(password: string, current?: string): Promise<void> {
    const me = this.user();
    if (!me) throw new Error('Sign in again to change your password.');
    const problem = passwordProblem(password, me.email);
    if (problem) throw new Error(problem);
    const client = await this.supa.db();
    if (current !== undefined) {
      const { error: wrong } = await client.auth.signInWithPassword({ email: me.email, password: current });
      if (wrong?.status === 429) throw new RateLimitedError('Too many attempts. Wait a few minutes, then try again.');
      if (wrong?.status === 400) throw new Error('That isn’t your current password. Check it and try again.');
      if (wrong) throw toAppError(wrong);
    }
    const { error } = await client.auth.updateUser({ password });
    if (error) {
      if (/different|same/i.test(error.message)) throw new Error(`Choose a password different from ${current === undefined ? 'the temporary' : 'your current'} one.`);
      if (/password/i.test(error.message)) throw new Error('That password isn’t strong enough. Use at least 8 characters with letters and numbers.');
      throw toAppError(error);
    }
    await this.supa.rpc('password_changed');
    await this.db.refresh();
  }

  /**
   * "Forgot password": emails a one-time link to /reset-password. Says the
   * same thing whether or not the email has an account, so the form can't be
   * used to find out who is registered.
   */
  async requestPasswordReset(email: string): Promise<void> {
    const address = email.trim().toLowerCase();
    if (address.length > LIMITS.email || !EMAIL_RE.test(address)) throw new Error('Enter a valid email address.');
    const client = await this.supa.db();
    const { error } = await client.auth.resetPasswordForEmail(address, { redirectTo: `${location.origin}/reset-password` });
    if (!error) return;
    if (error.status === 429) throw new RateLimitedError('Too many reset emails. Wait a few minutes, then try again.');
    // Unknown address and similar are deliberately not reported.
    if (error.status && error.status < 500) return;
    throw toAppError(error);
  }

  /** Sets a new password after opening the link from a reset email. */
  async resetPassword(password: string): Promise<void> {
    const me = this.user();
    if (!me || !this.recovering()) throw new Error('This reset link has expired. Ask for a new one.');
    const problem = passwordProblem(password, me.email);
    if (problem) throw new Error(problem);
    const client = await this.supa.db();
    const { error } = await client.auth.updateUser({ password });
    if (error) {
      if (/different|same/i.test(error.message)) throw new Error('Choose a password different from your old one.');
      if (/password/i.test(error.message)) throw new Error('That password isn’t strong enough. Use at least 8 characters with letters and numbers.');
      if (error.status === 401 || /session|jwt/i.test(error.message)) throw new Error('This reset link has expired. Ask for a new one.');
      throw toAppError(error);
    }
    // A temporary password from an admin is replaced too.
    if (me.must_change_password) await this.supa.rpc('password_changed');
    this.recovering.set(false);
    await this.db.refresh();
  }

  async updateProfile(patch: Partial<Pick<Profile, 'first_name' | 'last_name' | 'phone_number'>>): Promise<void> {
    const id = this.sessionId();
    if (!id) throw new Error('Sign in again to update your profile.');
    const clean: typeof patch = {};
    if (patch.first_name !== undefined) {
      if (!patch.first_name.trim()) throw new Error('Enter your first name.');
      if (patch.first_name.trim().length > LIMITS.name) throw new Error(`Keep each name under ${LIMITS.name} characters.`);
      clean.first_name = patch.first_name.trim();
    }
    if (patch.last_name !== undefined) {
      if (!patch.last_name.trim()) throw new Error('Enter your last name.');
      if (patch.last_name.trim().length > LIMITS.name) throw new Error(`Keep each name under ${LIMITS.name} characters.`);
      clean.last_name = patch.last_name.trim();
    }
    if (patch.phone_number !== undefined) {
      if (!PHONE_RE.test(patch.phone_number.trim())) throw new Error('Enter a valid phone number, like 0803 123 4567.');
      const taken = this.db.profiles().some((p) => p.id !== id && !p.is_guest && phoneKey(p.phone_number) === phoneKey(patch.phone_number!));
      if (taken) throw new Error('That phone number belongs to another account.');
      clean.phone_number = patch.phone_number.trim();
    }
    await this.supa.rpc('update_my_profile', {
      p_first_name: clean.first_name ?? null, p_last_name: clean.last_name ?? null, p_phone_number: clean.phone_number ?? null,
    });
    await this.db.refresh();
  }

  /** Ends this account's sessions on every other device; this one stays signed in. */
  async signOutOthers(): Promise<void> {
    const { error } = await (await this.supa.db()).auth.signOut({ scope: 'others' });
    if (error) throw toAppError(error);
  }

  async signOut(): Promise<void> {
    await this.supa
      .load()
      .then((client) => client?.auth.signOut())
      .catch(() => undefined);
    this.sessionId.set(null);
    this.router.navigateByUrl('/');
    await this.db.refresh().catch(() => undefined);
  }

  homeFor(profile: Profile | null = this.user()): string {
    if (profile?.must_change_password) return '/set-password';
    if (!profile || profile.is_active === false) return '/login';
    return ROLE_HOME[profile.role];
  }
}
