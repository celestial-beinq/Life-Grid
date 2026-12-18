import { Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Router } from '@angular/router';
import { DbService } from './db.service';
import { Profile, ROLE_HOME } from '../models';
import { DEMO_PASSWORD } from '../seed';
import { uid } from '../utils';
import { hashPassword, makeCredential, safeEqual } from '../crypto';

const MAX_ATTEMPTS = 5;
const LOCK_MS = 60_000;
const LOCK_KEY = 'lifegrid.signin-locks';
/** Upper bounds keep the 1,000-round hash and stored records from being abused with huge input. */
export const LIMITS = { name: 60, email: 254, password: 128, identifier: 254 } as const;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_RE = /^\+?[0-9\s-]{10,16}$/;

/** Comparable form of a Nigerian phone number: digits only, +234 → 0. */
export function phoneKey(s: string): string {
  return s.replace(/\D/g, '').replace(/^234/, '0');
}

const SESSION_KEY = 'lifegrid.session';

/** The most common leaked passwords that still pass an 8-character minimum. */
const WEAK_PASSWORDS = new Set([
  'password', 'password1', 'password123', '12345678', '123456789', '1234567890', '87654321',
  'qwertyuiop', 'qwerty123', 'iloveyou', 'abcd1234', '11111111', '00000000', 'letmein1',
  'welcome1', 'admin123', 'passw0rd', 'football', 'baseball', 'sunshine', 'princess',
  'lifegrid', 'demo1234',
]);

export interface RegisterInput {
  first_name: string;
  last_name: string;
  email: string;
  phone_number: string;
  password: string;
  account_type?: 'self' | 'caregiver';
}

/** Mock of Supabase Auth: a session holds the signed-in profile id. */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly db = inject(DbService);
  private readonly router = inject(Router);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly sessionId = signal<string | null>(this.readSession());

  readonly user = computed<Profile | null>(() => {
    const id = this.sessionId();
    return id ? (this.db.profiles().find((p) => p.id === id) ?? null) : null;
  });
  readonly isSignedIn = computed(() => this.user() !== null);

  /**
   * Failed sign-in attempts per identifier. Kept in storage so a page reload
   * doesn't reset the lockout. (Supabase Auth also rate-limits server-side.)
   */
  private readonly attempts = this.readLocks();

  /** Sign in with an email address or a phone number. */
  signIn(identifier: string, password: string, remember = true): Profile {
    if (identifier.length > LIMITS.identifier || password.length > LIMITS.password) {
      throw new Error('Those details don’t match an account. Check them and try again.');
    }
    const id = identifier.trim().toLowerCase();
    // Phone numbers can be typed many ways; lock on the normalised form so spacing can't dodge the limit.
    const lockKey = EMAIL_RE.test(id) ? id : phoneKey(id) || id;
    const lock = this.attempts.get(lockKey);
    if (lock && lock.until > Date.now()) {
      const secs = Math.ceil((lock.until - Date.now()) / 1000);
      throw new Error(`Too many attempts. Wait ${secs} seconds, then try again.`);
    }
    const asPhone = phoneKey(id);
    const profile = this.db
      .profiles()
      .find((p) => !p.is_guest && (p.email.toLowerCase() === id || (asPhone.length >= 10 && phoneKey(p.phone_number) === asPhone)));
    const cred = profile ? this.db.credentials()[profile.id] : undefined;
    const ok = !!cred && safeEqual(hashPassword(password, cred.salt), cred.hash);
    if (!profile || !ok) {
      const expired = !!lock && lock.until > 0 && lock.until <= Date.now();
      const fails = (expired ? 0 : (lock?.fails ?? 0)) + 1;
      this.attempts.set(lockKey, { fails, until: fails >= MAX_ATTEMPTS ? Date.now() + LOCK_MS : 0 });
      this.saveLocks();
      throw new Error(
        fails >= MAX_ATTEMPTS
          ? 'Too many attempts. Wait a minute, then try again.'
          : 'Those details don’t match an account. Check them and try again.',
      );
    }
    this.attempts.delete(lockKey);
    this.saveLocks();
    this.setSession(profile.id, remember);
    return profile;
  }

  /** Demo shortcut used by the role picker on the sign-in page. */
  signInAs(email: string): Profile {
    return this.signIn(email, DEMO_PASSWORD);
  }

  register(input: RegisterInput): Profile {
    const email = input.email.trim().toLowerCase();
    const first = input.first_name.trim();
    const last = input.last_name.trim();
    if (!first || !last) throw new Error('Enter your first and last name.');
    if (first.length > LIMITS.name || last.length > LIMITS.name) throw new Error(`Keep each name under ${LIMITS.name} characters.`);
    if (email.length > LIMITS.email || !EMAIL_RE.test(email)) throw new Error('Enter a valid email address.');
    if (!PHONE_RE.test(input.phone_number.trim())) throw new Error('Enter a valid phone number, like 0803 123 4567.');
    const pw = input.password ?? '';
    if (pw.length < 8) throw new Error('Use a password of at least 8 characters.');
    if (pw.length > LIMITS.password) throw new Error(`Use a password of at most ${LIMITS.password} characters.`);
    if (/^(.)\1+$/.test(pw) || WEAK_PASSWORDS.has(pw.toLowerCase())) {
      throw new Error('That password is too easy to guess. Try a longer phrase or mix in numbers and symbols.');
    }
    if (pw.toLowerCase().includes(email.split('@')[0]) && email.split('@')[0].length >= 4) {
      throw new Error('Don’t use your email name in your password. Pick something only you would know.');
    }
    if (this.db.profiles().some((p) => p.email.trim().toLowerCase() === email)) {
      throw new Error('An account with this email already exists. Sign in instead.');
    }
    // SOS guest records are unverified, so they never block (or get merged into) a real account.
    if (this.db.profiles().some((p) => !p.is_guest && phoneKey(p.phone_number) === phoneKey(input.phone_number))) {
      throw new Error('This phone number is already linked to an account. Sign in instead.');
    }
    const profile: Profile = {
      id: uid(),
      first_name: first,
      last_name: last,
      email,
      phone_number: input.phone_number.trim(),
      role: 'patient',
      account_type: input.account_type ?? 'self',
      created_at: new Date().toISOString(),
    };
    this.db.mutate((d) => {
      d.profiles.push(profile);
      d.credentials[profile.id] = makeCredential(input.password);
      this.db.log(profile.id, { action: 'Registered account', entity: 'profile', entity_id: profile.id, detail: profile.email }, d);
    });
    this.setSession(profile.id);
    return profile;
  }

  updateProfile(patch: Partial<Pick<Profile, 'first_name' | 'last_name' | 'phone_number'>>): void {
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
    this.db.mutate((d) => {
      const p = d.profiles.find((x) => x.id === id);
      if (p) Object.assign(p, clean);
    });
  }

  signOut(): void {
    this.setSession(null);
    this.router.navigateByUrl('/');
  }

  homeFor(profile: Profile | null = this.user()): string {
    return profile ? ROLE_HOME[profile.role] : '/login';
  }

  private setSession(id: string | null, remember = true) {
    this.sessionId.set(id);
    if (!this.browser) return;
    try {
      localStorage.removeItem(SESSION_KEY);
      sessionStorage.removeItem(SESSION_KEY);
      if (id) (remember ? localStorage : sessionStorage).setItem(SESSION_KEY, id);
    } catch {
      /* session stays in memory */
    }
  }

  private readSession(): string | null {
    if (!this.browser) return null;
    try {
      const id = localStorage.getItem(SESSION_KEY) ?? sessionStorage.getItem(SESSION_KEY);
      // Ignore anything that isn't a plain id (tampered or corrupted storage).
      return id && /^[\w-]{1,64}$/.test(id) ? id : null;
    } catch {
      return null;
    }
  }

  private readLocks(): Map<string, { fails: number; until: number }> {
    const map = new Map<string, { fails: number; until: number }>();
    if (!this.browser) return map;
    try {
      const raw = JSON.parse(localStorage.getItem(LOCK_KEY) ?? '{}') as Record<string, unknown>;
      for (const [k, v] of Object.entries(raw)) {
        const fails = Number((v as { fails?: unknown })?.fails);
        const until = Number((v as { until?: unknown })?.until);
        if (Number.isFinite(fails) && Number.isFinite(until)) map.set(k, { fails, until });
      }
    } catch {
      /* start clean */
    }
    return map;
  }

  private saveLocks(): void {
    if (!this.browser) return;
    try {
      // Drop expired entries so the record stays small.
      const now = Date.now();
      const live = [...this.attempts].filter(([, v]) => v.until > now || v.fails > 0).slice(-50);
      localStorage.setItem(LOCK_KEY, JSON.stringify(Object.fromEntries(live)));
    } catch {
      /* lockout stays in memory */
    }
  }
}
