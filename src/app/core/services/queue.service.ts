import { Injectable, inject } from '@angular/core';
import { DbService, fromDb } from './db.service';
import { SupabaseService } from './supabase.service';
import { QueueEntry } from '../models';
import { minutesSince, todayISO } from '../utils';

const DEFAULT_CONSULT_MIN = 14;

export function lineKey(q: QueueEntry): number {
  return q.sort_key ?? q.token_number;
}

/**
 * Multi-tier priority queue (Ch. 2.2.1, non-preemptive):
 * emergency tokens waiting at the hospital go first, then the doctor's own
 * regular tokens in check-in order. A consultation already in progress is
 * never interrupted.
 */
@Injectable({ providedIn: 'root' })
export class QueueService {
  private readonly db = inject(DbService);
  private readonly supa = inject(SupabaseService);

  today(hospitalId: string): QueueEntry[] {
    const t = todayISO();
    return this.db.queues().filter((q) => q.hospital_id === hospitalId && q.queue_date === t);
  }

  entry(id: string | undefined): QueueEntry | undefined {
    return this.db.queues().find((q) => q.id === id);
  }

  forAppointment(appointmentId: string): QueueEntry | undefined {
    return this.db.queues().find((q) => q.appointment_id === appointmentId);
  }

  forEmergency(emergencyId: string): QueueEntry | undefined {
    return this.db.queues().find((q) => q.emergency_id === emergencyId);
  }

  /** Unassigned emergency tokens go to General Medicine doctors, whoever calls first. */
  private takesEmergencies(doctorId: string): boolean {
    const doc = this.db.profiles().find((p) => p.id === doctorId);
    return this.db.departments().find((d) => d.id === doc?.department_id)?.code === 'GEN';
  }

  /** Waiting line for one doctor, in the order they will be called. */
  lineFor(hospitalId: string, doctorId: string): QueueEntry[] {
    const all = this.today(hospitalId).filter((q) => q.status === 'waiting');
    const takesEmg = this.takesEmergencies(doctorId);
    const emergencies = all.filter(
      (q) => q.queue_type === 'emergency' && (q.doctor_id === doctorId || (!q.doctor_id && takesEmg)),
    );
    const regular = all.filter((q) => q.queue_type === 'regular' && q.doctor_id === doctorId);
    const byKey = (a: QueueEntry, b: QueueEntry) => lineKey(a) - lineKey(b);
    return [...emergencies.sort(byKey), ...regular.sort(byKey)];
  }

  /** Whoever the doctor currently has called or in the room. */
  activeFor(hospitalId: string, doctorId: string): QueueEntry | undefined {
    return this.today(hospitalId).find((q) => q.doctor_id === doctorId && (q.status === 'called' || q.status === 'in_consultation'));
  }

  avgConsultMinutes(doctorId?: string): number {
    // Visitors can't read past days' queue rows, so the server averages them.
    const avgs = this.db.consultAverages();
    const xs = doctorId ? [avgs[doctorId]].filter((x) => x !== undefined) : Object.values(avgs);
    return xs.length ? Math.max(5, Math.round(xs.reduce((a, b) => a + b, 0) / xs.length)) : DEFAULT_CONSULT_MIN;
  }

  /** Position (1 = next) and estimated wait for a waiting entry. */
  standing(entry: QueueEntry): { ahead: number; position: number; waitMin: number } {
    if (entry.status !== 'waiting' || (!entry.doctor_id && entry.queue_type === 'regular')) {
      return { ahead: 0, position: 0, waitMin: 0 };
    }
    const doctorId = entry.doctor_id ?? '';
    const line = entry.doctor_id
      ? this.lineFor(entry.hospital_id, doctorId)
      : this.today(entry.hospital_id).filter((q) => q.status === 'waiting' && q.queue_type === 'emergency').sort((a, b) => lineKey(a) - lineKey(b));
    const ahead = Math.max(0, line.findIndex((q) => q.id === entry.id));
    const avg = this.avgConsultMinutes(entry.doctor_id);
    const active = entry.doctor_id ? this.activeFor(entry.hospital_id, entry.doctor_id) : undefined;
    const remaining = active?.started_at ? Math.max(2, avg - minutesSince(active.started_at, this.db.now())) : active ? avg : 0;
    return { ahead, position: ahead + 1, waitMin: Math.round(ahead * avg + remaining) };
  }

  /** Calls the next patient in the signed-in doctor's line (emergencies first). */
  async callNext(): Promise<QueueEntry | undefined> {
    const row = await this.supa.rpc<{ id: string | null } | null>('call_next');
    await this.db.refresh();
    return row?.id ? fromDb<QueueEntry>(row) : undefined;
  }

  recall(entryId: string): Promise<void> {
    return this.server('recall_token', { p_entry: entryId });
  }

  start(entryId: string): Promise<void> {
    return this.server('start_consult', { p_entry: entryId });
  }

  complete(entryId: string, notes: string): Promise<void> {
    return this.server('complete_consult', { p_entry: entryId, p_notes: notes.trim().slice(0, 2000) });
  }

  /** 12a: after two calls, a no-show; otherwise move to the back of the line. */
  async flagAbsent(entryId: string): Promise<'requeued' | 'no_show'> {
    const outcome = await this.supa.rpc<'requeued' | 'no_show'>('flag_absent', { p_entry: entryId });
    await this.db.refresh();
    return outcome;
  }

  private async server(fn: string, args: Record<string, unknown>): Promise<void> {
    await this.supa.rpc(fn, args);
    await this.db.refresh();
  }
}
