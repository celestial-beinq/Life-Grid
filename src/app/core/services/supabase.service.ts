import { Injectable, InjectionToken, PLATFORM_ID, inject } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
// Type-only: the library itself is loaded on demand (see SupabaseService.load) so it stays out of the initial bundle.
import type { SupabaseClient } from '@supabase/supabase-js';
import { DuplicateSosError, NotAllowedError, RateLimitedError, SlotTakenError } from '../errors';

export interface SupabaseConfig {
  url: string;
  key: string;
}

/**
 * The project to talk to. Null (the default, and in unit tests) means none is
 * configured: the app shows no data and nobody can sign in.
 */
export const SUPABASE_CONFIG = new InjectionToken<SupabaseConfig | null>('SUPABASE_CONFIG', { factory: () => null });

const REMEMBER_KEY = 'lifegrid.remember';

/**
 * Session storage for Supabase Auth that honours "Keep me signed in":
 * remembered sessions live in localStorage, others in sessionStorage (gone
 * when the browser closes).
 */
const authStorage = {
  getItem(key: string): string | null {
    try {
      return localStorage.getItem(key) ?? sessionStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem(key: string, value: string): void {
    try {
      const remember = localStorage.getItem(REMEMBER_KEY) !== '0';
      (remember ? localStorage : sessionStorage).setItem(key, value);
      (remember ? sessionStorage : localStorage).removeItem(key);
    } catch {
      /* session stays in memory */
    }
  },
  removeItem(key: string): void {
    try {
      localStorage.removeItem(key);
      sessionStorage.removeItem(key);
    } catch {
      /* nothing stored */
    }
  },
};

export function setRemember(on: boolean): void {
  try {
    localStorage.setItem(REMEMBER_KEY, on ? '1' : '0');
  } catch {
    /* default: remembered */
  }
}

interface ServerError {
  message?: string;
  hint?: string | null;
  details?: string | null;
  code?: string;
}

const OFFLINE = 'We can’t reach the server. Check your connection and try again.';
/** Shown when the app was built without a Supabase project. */
export const NOT_CONFIGURED = 'Life-Grid isn’t connected to a database. Add the Supabase URL and publishable key (src/environments/supabase.config.ts), then rebuild.';
/** Shown while the Supabase project has no Life-Grid tables yet. */
export const NOT_SET_UP = 'Live data isn’t available yet: the database hasn’t been set up. Run supabase/setup-all.sql and supabase/seed.sql in the Supabase SQL Editor.';

/** Turns a Supabase/PostgREST error into the app's error types and plain-language messages. */
export function toAppError(e: ServerError | Error | null | undefined): Error {
  const err = (e ?? {}) as ServerError;
  const msg = err.message ?? '';
  switch (err.hint) {
    case 'not_allowed':
      return new NotAllowedError(msg || undefined);
    case 'slot_taken':
      return new SlotTakenError(msg || undefined);
    case 'rate_limited':
      return new RateLimitedError(msg);
    case 'duplicate_sos': {
      let reference = '';
      try {
        reference = (JSON.parse(err.details ?? '{}') as { reference?: string }).reference ?? '';
      } catch {
        /* keep the message */
      }
      return new DuplicateSosError(null, reference, msg);
    }
    case 'invalid':
      return new Error(msg);
  }
  if (/fetch|network|load failed/i.test(msg)) return new Error(OFFLINE);
  // Table or function missing: the project's SQL hasn't been run (or is older than this app).
  if (err.code === 'PGRST205' || err.code === 'PGRST202' || err.code === '42P01' || err.code === '42883') return new Error(NOT_SET_UP);
  if (err.code === '42501' || /permission denied/i.test(msg)) return new NotAllowedError();
  // Anything else is unexpected: keep internals out of the UI.
  console.error('Supabase error', e);
  return new Error('Something went wrong on our side. Try again in a moment.');
}

/** The Supabase client, created in the browser only when a project is configured. */
@Injectable({ providedIn: 'root' })
export class SupabaseService {
  private readonly config = inject(SUPABASE_CONFIG);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  /**
   * True when a Supabase project is configured. Also true during server
   * rendering, which then renders empty lists that the browser fills in.
   */
  readonly enabled = !!this.config?.url && !!this.config?.key;

  /** True when a client can exist here: a project is configured and we're in the browser. */
  readonly available = this.enabled && this.browser;

  private loading: Promise<SupabaseClient | null> | null = null;

  /**
   * The client, or null when there is none (no project, or server rendering).
   * The supabase-js library is downloaded on first call, then reused.
   */
  load(): Promise<SupabaseClient | null> {
    if (!this.available) return Promise.resolve(null);
    this.loading ??= import('@supabase/supabase-js').then(({ createClient }) =>
      createClient(this.config!.url, this.config!.key, {
        auth: { storage: authStorage, storageKey: 'lifegrid.auth', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
      }),
    );
    return this.loading;
  }

  /** The client; throws the offline message when there isn't one. */
  async db(): Promise<SupabaseClient> {
    let client: SupabaseClient | null;
    try {
      client = await this.load();
    } catch {
      this.loading = null; // a failed download (e.g. offline) can be retried
      throw new Error(OFFLINE);
    }
    if (!client) throw new Error(OFFLINE);
    return client;
  }

  /** Calls a database function and throws the app's error types on failure. */
  async rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
    const db = await this.db();
    let res;
    try {
      res = await db.rpc(fn, args);
    } catch (e) {
      throw toAppError(e as Error);
    }
    if (res.error) throw toAppError(res.error);
    return res.data as T;
  }
}
