import { Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { AuditEntry, DbState } from '../models';
import { DB_VERSION, buildSeed } from '../seed';
import { todayISO, uid } from '../utils';

const STORAGE_KEY = 'lifegrid.db';

const TABLES = ['profiles', 'hospitals', 'departments', 'schedules', 'appointments', 'emergencies', 'queues', 'notifications', 'audit'] as const;

/** Shape check for data read back from storage, which anyone with devtools can edit. */
function isDbState(v: unknown): v is DbState {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const s = v as Record<string, unknown>;
  if (s['version'] !== DB_VERSION) return false;
  if (!TABLES.every((t) => Array.isArray(s[t]) && (s[t] as unknown[]).every((row) => !!row && typeof row === 'object'))) return false;
  const creds = s['credentials'];
  return creds === undefined || (typeof creds === 'object' && creds !== null && !Array.isArray(creds));
}

/**
 * In-browser stand-in for the Supabase backend.
 *
 * - State lives in one signal, persisted to localStorage.
 * - The `storage` event replays writes from other tabs, which mimics
 *   Supabase Realtime (postgres_changes): open the patient view in one tab
 *   and the doctor desk in another and both update live.
 *
 * Replace the read/write internals with supabase-js calls and channel
 * subscriptions; the domain services above this keep the same API.
 */
@Injectable({ providedIn: 'root' })
export class DbService {
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly state = signal<DbState>(this.load());

  /** Ticks every 15s so "x min ago" and wait estimates stay current. */
  readonly now = signal(Date.now());
  /** Bumped whenever another tab writes; lets pages react (e.g. alarm sound). */
  readonly remoteWrites = signal(0);

  readonly profiles = computed(() => this.state().profiles);
  readonly hospitals = computed(() => this.state().hospitals);
  readonly departments = computed(() => this.state().departments);
  readonly schedules = computed(() => this.state().schedules);
  readonly appointments = computed(() => this.state().appointments);
  readonly emergencies = computed(() => this.state().emergencies);
  readonly queues = computed(() => this.state().queues);
  readonly notifications = computed(() => this.state().notifications);
  readonly audit = computed(() => this.state().audit);
  /** Salted password hashes (Supabase Auth keeps these server-side). */
  readonly credentials = computed(() => this.state().credentials ?? {});

  constructor() {
    if (!this.browser) return;
    window.addEventListener('storage', (e) => {
      if (e.key !== STORAGE_KEY || !e.newValue) return;
      try {
        const incoming = JSON.parse(e.newValue) as unknown;
        if (!isDbState(incoming)) return; // ignore writes that don't look like our data
        this.state.set(incoming);
        this.remoteWrites.update((n) => n + 1);
      } catch {
        /* ignore malformed writes */
      }
    });
    setInterval(() => this.now.set(Date.now()), 15000);
  }

  mutate(fn: (draft: DbState) => void): void {
    const next = structuredClone(this.state());
    fn(next);
    this.state.set(next);
    this.persist(next);
  }

  log(actorId: string, entry: Omit<AuditEntry, 'id' | 'actor_id' | 'created_at'>, draft: DbState): void {
    draft.audit.unshift({ ...entry, id: uid(), actor_id: actorId, created_at: new Date().toISOString() });
    draft.audit = draft.audit.slice(0, 300);
  }

  reset(): void {
    const fresh = buildSeed();
    this.state.set(fresh);
    this.persist(fresh);
  }

  private load(): DbState {
    if (!this.browser) return buildSeed();
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        // Re-seed when the data is malformed, the schema changes or the demo
        // day has rolled over, so the live queue always has a realistic "today".
        if (isDbState(parsed) && parsed.seeded_on === todayISO()) return parsed;
      }
    } catch {
      /* fall through to seed */
    }
    const fresh = buildSeed();
    this.persist(fresh);
    return fresh;
  }

  private persist(s: DbState): void {
    if (!this.browser) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
    } catch {
      /* storage full or blocked — app keeps working in memory */
    }
  }
}
