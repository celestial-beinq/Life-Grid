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
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_RE = /^\+?[0-9\s-]{10,16}$/;

/** Comparable form of a Nigerian phone number: digits only, +234 → 0. */
export function phoneKey(s: string): string {
  return s.replace(/\D/g, '').replace(/^234/, '0');
}

const SESSION_KEY = 'lifegrid.session';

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

  /** Failed sign-in attempts per identifier (in memory; Supabase rate-limits server-side). */
  private readonly attempts = new Map<string, { fails: number; until: number }>();

  /** Sign in with an email address or a phone number. */
  signIn(identifier: string, password: string, remember = true): Profile {
    const id = identifier.trim().toLowerCase();
    const lockKey = id;
    const lock = this.attempts.get(lockKey);
    if (lock && lock.until > Date.now()) {
      const secs = Math.ceil((lock.until - Date.now()) / 1000);
      throw new Error(`Too many attempts. Wait ${secs} seconds, then try again.`);
    }
    const asPhone = phoneKey(id);
    const profile = this.db
      .profiles()
      .find((p) => p.email.toLowerCase() === id || (asPhone.length >= 10 && phoneKey(p.phone_number) === asPhone));
    const cred = profile ? this.db.credentials()[profile.id] : undefined;
    const ok = !!cred && safeEqual(hashPassword(password, cred.salt), cred.hash);
    if (!profile || !ok) {
      const fails = (lock && lock.until <= Date.now() ? 0 : (lock?.fails ?? 0)) + 1;
      this.attempts.set(lockKey, { fails, until: fails >= MAX_ATTEMPTS ? Date.now() + LOCK_MS : 0 });
      throw new Error(
        fails >= MAX_ATTEMPTS
          ? 'Too many attempts. Wait a minute, then try again.'
          : 'Those details don’t match an account. Check them and try again.',
      );
    }
    this.attempts.delete(lockKey);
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
    if (!EMAIL_RE.test(email)) throw new Error('Enter a valid email address.');
    if (!PHONE_RE.test(input.phone_number.trim())) throw new Error('Enter a valid phone number, like 0803 123 4567.');
    if ((input.password ?? '').length < 8) throw new Error('Use a password of at least 8 characters.');
    if (this.db.profiles().some((p) => p.email.trim().toLowerCase() === email)) {
      throw new Error('An account with this email already exists. Sign in instead.');
    }
    if (this.db.profiles().some((p) => phoneKey(p.phone_number) === phoneKey(input.phone_number))) {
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
      clean.first_name = patch.first_name.trim();
    }
    if (patch.last_name !== undefined) {
      if (!patch.last_name.trim()) throw new Error('Enter your last name.');
      clean.last_name = patch.last_name.trim();
    }
    if (patch.phone_number !== undefined) {
      if (!PHONE_RE.test(patch.phone_number.trim())) throw new Error('Enter a valid phone number, like 0803 123 4567.');
      const taken = this.db.profiles().some((p) => p.id !== id && phoneKey(p.phone_number) === phoneKey(patch.phone_number!));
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
      return localStorage.getItem(SESSION_KEY) ?? sessionStorage.getItem(SESSION_KEY);
    } catch {
      return null;
    }
  }
}
