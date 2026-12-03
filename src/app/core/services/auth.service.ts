import { Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Router } from '@angular/router';
import { DbService } from './db.service';
import { Profile, ROLE_HOME } from '../models';
import { DEMO_PASSWORD } from '../seed';
import { uid } from '../utils';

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

  /** Sign in with an email address or a phone number. */
  signIn(identifier: string, password: string, remember = true): Profile {
    const id = identifier.trim().toLowerCase();
    const digits = (s: string) => s.replace(/\D/g, '').replace(/^234/, '0');
    const asPhone = digits(id);
    const profile = this.db
      .profiles()
      .find((p) => p.email.toLowerCase() === id || (asPhone.length >= 10 && digits(p.phone_number) === asPhone));
    if (!profile || password !== DEMO_PASSWORD) {
      throw new Error('Those details don’t match an account. Check them and try again.');
    }
    this.setSession(profile.id, remember);
    return profile;
  }

  /** Demo shortcut used by the role picker on the sign-in page. */
  signInAs(email: string): Profile {
    return this.signIn(email, DEMO_PASSWORD);
  }

  register(input: RegisterInput): Profile {
    const exists = this.db.profiles().some((p) => p.email.toLowerCase() === input.email.toLowerCase());
    if (exists) throw new Error('An account with this email already exists. Sign in instead.');
    const profile: Profile = {
      id: uid(),
      first_name: input.first_name.trim(),
      last_name: input.last_name.trim(),
      email: input.email.trim(),
      phone_number: input.phone_number.trim(),
      role: 'patient',
      account_type: input.account_type ?? 'self',
      created_at: new Date().toISOString(),
    };
    this.db.mutate((d) => {
      d.profiles.push(profile);
      this.db.log(profile.id, { action: 'Registered account', entity: 'profile', entity_id: profile.id, detail: profile.email }, d);
    });
    this.setSession(profile.id);
    return profile;
  }

  updateProfile(patch: Partial<Pick<Profile, 'first_name' | 'last_name' | 'phone_number'>>): void {
    const id = this.sessionId();
    if (!id) return;
    this.db.mutate((d) => {
      const p = d.profiles.find((x) => x.id === id);
      if (p) Object.assign(p, patch);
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
