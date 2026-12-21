import { Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { AppNotification, AuditEntry, DbState, Department, DoctorSchedule, EmergencyRequest, Hospital, Profile, QueueEntry, Appointment } from '../models';
import { DB_VERSION, buildSeed } from '../seed';
import { addDays, todayISO, uid } from '../utils';
import type { SupabaseClient } from '@supabase/supabase-js';
import { NOT_SET_UP, SupabaseService, toAppError } from './supabase.service';

const STORAGE_KEY = 'lifegrid.db';

const TABLES = ['profiles', 'hospitals', 'departments', 'schedules', 'appointments', 'emergencies', 'queues', 'notifications', 'audit'] as const;

/** Columns of the public queue board (the queue_board view), readable by everyone. */
const BOARD_COLUMNS =
  'id,hospital_id,department_id,doctor_id,token_code,queue_type,token_number,sort_key,queue_date,status,call_count,checked_in_at,called_at,started_at,completed_at';
/** Staff analytics look back this far. */
const HISTORY_DAYS = 90;
/** Safety net in case a Realtime event is missed (e.g. after the laptop sleeps). */
const POLL_MS = 30_000;

/** Shape check for data read back from storage, which anyone with devtools can edit. */
function isDbState(v: unknown): v is DbState {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const s = v as Record<string, unknown>;
  if (s['version'] !== DB_VERSION) return false;
  if (!TABLES.every((t) => Array.isArray(s[t]) && (s[t] as unknown[]).every((row) => !!row && typeof row === 'object'))) return false;
  const creds = s['credentials'];
  return creds === undefined || (typeof creds === 'object' && creds !== null && !Array.isArray(creds));
}

function emptyState(): DbState {
  return {
    version: DB_VERSION, seeded_on: todayISO(), profiles: [], hospitals: [], departments: [], schedules: [],
    appointments: [], emergencies: [], queues: [], notifications: [], audit: [], credentials: {},
  };
}

/** One row from Supabase in the app's shape (nulls dropped). */
export function fromDb<T>(row: unknown): T {
  return clean<T>([row])[0];
}

/** Postgres nulls become missing fields, matching the optional fields in models.ts. */
function clean<T>(rows: unknown[] | null | undefined): T[] {
  return (rows ?? []).map((r) => {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(r as Record<string, unknown>)) if (v !== null) out[k] = v;
    return out as T;
  });
}

export interface BookedSlot {
  doctor_id: string;
  appointment_date: string;
  appointment_time: string;
}

/**
 * The app's data, as signals.
 *
 * With a Supabase project configured (supabase.config.ts), every table is
 * loaded through Row Level Security, so each person holds only what they may
 * see, and Realtime keeps it live. Writes go through database functions (see
 * the domain services), followed by `refresh()`.
 *
 * Without one, it's an in-browser demo store persisted to localStorage, where
 * the `storage` event replays writes from other tabs to mimic Realtime.
 */
@Injectable({ providedIn: 'root' })
export class DbService {
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly supa = inject(SupabaseService);
  /** True when data comes from Supabase rather than the demo store. */
  readonly remote = this.supa.enabled;
  private readonly state = signal<DbState>(this.remote ? emptyState() : this.load());

  /** Ticks every 15s so "x min ago" and wait estimates stay current. */
  readonly now = signal(Date.now());
  /** Bumped whenever someone else changes data; lets pages react (e.g. alarm sound). */
  readonly remoteWrites = signal(0);
  /**
   * Whose data is loaded: a user id, null for signed out, undefined until the
   * first load finishes. Lets guards wait for the session's own profile.
   */
  readonly loadedFor = signal<string | null | undefined>(this.remote ? undefined : null);
  /** Taken slots for every doctor, without who holds them (booking page). */
  readonly bookedSlots = signal<BookedSlot[]>([]);
  /** Server-side average consult minutes per doctor (wait estimates for visitors). */
  readonly consultAverages = signal<Record<string, number>>({});
  /** Why the last load failed (offline, project not set up…); null once a load succeeds. */
  readonly loadError = signal<string | null>(null);

  readonly profiles = computed(() => this.state().profiles);
  readonly hospitals = computed(() => this.state().hospitals);
  readonly departments = computed(() => this.state().departments);
  readonly schedules = computed(() => this.state().schedules);
  readonly appointments = computed(() => this.state().appointments);
  readonly emergencies = computed(() => this.state().emergencies);
  readonly queues = computed(() => this.state().queues);
  readonly notifications = computed(() => this.state().notifications);
  readonly audit = computed(() => this.state().audit);
  /** Salted password hashes (demo store only; Supabase Auth keeps these server-side). */
  readonly credentials = computed(() => this.state().credentials ?? {});

  private inFlight: Promise<void> | null = null;
  private again = false;
  private pending: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    if (!this.browser) return;
    setInterval(() => this.now.set(Date.now()), 15000);
    if (this.remote) {
      this.listen();
      return;
    }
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
  }

  // -------------------------------------------------------------------------
  // Supabase
  // -------------------------------------------------------------------------

  /**
   * Reloads everything the current session may read. Calls made while a load
   * is running are folded into one more load after it, and every caller's
   * promise resolves once data at least as new as their call has arrived.
   */
  refresh(): Promise<void> {
    if (!this.remote || !this.supa.available) return Promise.resolve();
    if (this.inFlight) {
      this.again = true;
      return this.inFlight;
    }
    this.inFlight = (async () => {
      try {
        do {
          this.again = false;
          await this.fetchAll();
        } while (this.again);
        this.loadError.set(null);
      } catch (e) {
        // Say why, and still let pages render (empty) instead of waiting forever
        // on a load that may never succeed. The poll keeps retrying.
        this.loadError.set(e instanceof Error ? e.message : String(e));
        const { data } = await this.supa
          .db()
          .then((db) => db.auth.getSession())
          .catch(() => ({ data: { session: null } }));
        const who = data.session?.user.id ?? null;
        // Never leave one person's rows on screen after someone else signs in or out.
        if (this.loadedFor() !== who) this.state.set(this.withExtra(emptyState()));
        this.loadedFor.set(who);
        throw e;
      } finally {
        this.inFlight = null;
      }
    })();
    return this.inFlight;
  }

  /**
   * Rows fetched outside `refresh`, e.g. a public SOS alert opened by its link
   * (visitors can't read the emergencies table itself). Kept across reloads.
   */
  private readonly extra = { emergencies: new Map<string, EmergencyRequest>(), profiles: new Map<string, Profile>(), queues: new Map<string, QueueEntry>() };

  merge(rows: { emergencies?: EmergencyRequest[]; profiles?: Profile[]; queues?: QueueEntry[] }): void {
    for (const r of rows.emergencies ?? []) this.extra.emergencies.set(r.id, r);
    for (const r of rows.profiles ?? []) this.extra.profiles.set(r.id, r);
    for (const r of rows.queues ?? []) this.extra.queues.set(r.id, r);
    this.state.update((s) => this.withExtra(s));
  }

  /** Adds kept rows the main load didn't return (what the main load returned wins). */
  private withExtra(s: DbState): DbState {
    const add = <T extends { id: string }>(list: T[], more: Map<string, T>) => {
      if (!more.size) return list;
      const have = new Map(list.map((x) => [x.id, x]));
      for (const [id, row] of more) have.set(id, { ...row, ...have.get(id) });
      return [...have.values()];
    };
    return {
      ...s,
      emergencies: add(s.emergencies, this.extra.emergencies),
      profiles: add(s.profiles, this.extra.profiles),
      queues: add(s.queues, this.extra.queues),
    };
  }

  private async fetchAll(): Promise<void> {
    const db = await this.supa.db();
    const { data: auth } = await db.auth.getSession();
    const me = auth.session?.user.id ?? null;
    const since = addDays(todayISO(), -HISTORY_DAYS);
    const all = <T>(p: PromiseLike<{ data: unknown[] | null; error: unknown }>) =>
      Promise.resolve(p).then(({ data, error }) => {
        if (error) throw toAppError(error as Error);
        return clean<T>(data);
      });
    const none = <T>() => Promise.resolve([] as T[]);

    const [hospitals, departments, schedules, directory, profiles, appointments, emergencies, queues, notes, notifications, audit, booked, averages] =
      await Promise.all([
        all<Hospital>(db.from('hospitals').select('*').order('name')),
        all<Department>(db.from('departments').select('*').order('name')),
        all<DoctorSchedule>(db.from('doctor_schedules').select('*')),
        all<Profile>(db.from('staff_directory').select('*')),
        me ? all<Profile>(db.from('profiles').select('*')) : none<Profile>(),
        me ? all<Appointment>(db.from('appointments').select('*').gte('appointment_date', since)) : none<Appointment>(),
        me ? all<EmergencyRequest>(db.from('emergency_requests').select('*').gte('created_at', since)) : none<EmergencyRequest>(),
        // Today's board for everyone (no patient columns), then the full rows this
        // session may read (own visits, or the facility's for staff) layered on top.
        Promise.all([
          all<QueueEntry>(db.from('queue_board').select(BOARD_COLUMNS).range(0, 4999)).catch((e) => {
            // Project not yet migrated to the queue_board view: read the board the old way.
            if (!(e instanceof Error) || e.message !== NOT_SET_UP) throw e;
            return all<QueueEntry>(db.from('queue_entries').select(BOARD_COLUMNS).eq('queue_date', todayISO()).range(0, 4999));
          }),
          me
            ? all<QueueEntry>(db.from('queue_entries').select('*').gte('queue_date', since).order('queue_date').range(0, 4999))
            : none<QueueEntry>(),
        ]).then(([board, full]) => {
          const rows = new Map(board.map((q) => [q.id, q]));
          for (const q of full) rows.set(q.id, q);
          return [...rows.values()];
        }),
        me ? all<{ queue_entry_id: string; notes: string }>(db.from('consult_notes').select('queue_entry_id,notes')) : none<{ queue_entry_id: string; notes: string }>(),
        me ? all<AppNotification>(db.from('notifications').select('*').order('created_at', { ascending: false }).limit(200)) : none<AppNotification>(),
        me ? all<AuditEntry>(db.from('audit_log').select('*').order('created_at', { ascending: false }).limit(300)) : none<AuditEntry>(),
        all<BookedSlot>(db.from('booked_slots').select('*')),
        all<{ doctor_id: string; avg_minutes: number }>(db.from('consult_averages').select('doctor_id,avg_minutes')),
      ]);

    // Doctors from the public directory (no email or phone), overlaid with any
    // full profiles this session may read.
    const people = new Map<string, Profile>();
    for (const p of directory) people.set(p.id, { ...p, email: p.email ?? '', phone_number: p.phone_number ?? '' });
    for (const p of profiles) people.set(p.id, p);
    const noteOf = new Map(notes.map((n) => [n.queue_entry_id, n.notes]));

    this.state.set(this.withExtra({
      ...emptyState(),
      hospitals,
      departments,
      schedules,
      profiles: [...people.values()],
      appointments,
      emergencies,
      queues: queues.map((q) => ({ ...q, notes: noteOf.get(q.id) })),
      notifications,
      audit,
    }));
    this.bookedSlots.set(booked);
    this.consultAverages.set(Object.fromEntries(averages.map((a) => [a.doctor_id, a.avg_minutes])));
    this.loadedFor.set(me);
  }

  /** Realtime: any change someone may see triggers one coalesced reload. */
  private listen(): void {
    this.supa
      .load()
      .then((db) => db && this.subscribe(db))
      .catch(() => undefined); // offline: the poll below keeps retrying via refresh()
    setInterval(() => {
      if (document.visibilityState === 'visible') this.refresh().catch(() => undefined);
    }, POLL_MS);
  }

  private subscribe(db: SupabaseClient): void {
    const soon = (external: boolean) => {
      if (external) this.remoteWrites.update((n) => n + 1);
      if (this.pending) clearTimeout(this.pending);
      this.pending = setTimeout(() => {
        this.pending = null;
        this.refresh().catch(() => undefined);
      }, 250);
    };
    let channel = db.channel('lifegrid-db');
    for (const table of ['hospitals', 'departments', 'doctor_schedules', 'appointments', 'emergency_requests', 'queue_entries', 'queue_board_pulse', 'notifications', 'profiles']) {
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table }, () => soon(true));
    }
    channel.subscribe();
    // Signing in or out changes what this browser may read. (Supabase asks
    // that no awaits happen inside this callback, hence the timer.)
    db.auth.onAuthStateChange((event) => {
      if (event === 'TOKEN_REFRESHED') return;
      soon(false);
    });
  }

  /** Marks the signed-in person's inbox as read. */
  async markNotificationsRead(userId: string): Promise<void> {
    if (this.remote) {
      // Show it straight away; the server confirms in the background.
      this.state.update((s) => ({ ...s, notifications: s.notifications.map((n) => (n.user_id === userId ? { ...n, read: true } : n)) }));
      const { error } = await (await this.supa.db()).rpc('mark_notifications_read');
      if (error) throw toAppError(error);
      return;
    }
    this.mutate((d) => d.notifications.forEach((n) => n.user_id === userId && (n.read = true)));
  }

  // -------------------------------------------------------------------------
  // Demo store
  // -------------------------------------------------------------------------

  mutate(fn: (draft: DbState) => void): void {
    if (this.remote) throw new Error('This change must go through the server.');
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
    if (this.remote) throw new Error('Live data can’t be reset from the app. Re-run seed.sql in the Supabase SQL Editor instead.');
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
