import { Injectable, inject } from '@angular/core';
import { DbService, fromDb } from './db.service';
import { SupabaseService } from './supabase.service';
import { DbState, QueueEntry, QueueStatus } from '../models';
import { NotAllowedError, actorIn } from './policy';
import { minutesSince, todayISO } from '../utils';
import { pushNotification } from './notify';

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
    if (this.db.remote) {
      // Visitors can't read past days' queue rows, so the server averages them.
      const avgs = this.db.consultAverages();
      const xs = doctorId ? [avgs[doctorId]].filter((x) => x !== undefined) : Object.values(avgs);
      return xs.length ? Math.max(5, Math.round(xs.reduce((a, b) => a + b, 0) / xs.length)) : DEFAULT_CONSULT_MIN;
    }
    const done = this.db
      .queues()
      .filter((q) => q.status === 'completed' && q.started_at && q.completed_at && (!doctorId || q.doctor_id === doctorId))
      .slice(-40);
    if (!done.length) return DEFAULT_CONSULT_MIN;
    const total = done.reduce((s, q) => s + (new Date(q.completed_at!).getTime() - new Date(q.started_at!).getTime()) / 60000, 0);
    return Math.max(5, Math.round(total / done.length));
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

  async callNext(hospitalId: string, doctorId: string): Promise<QueueEntry | undefined> {
    if (this.db.remote) {
      const row = await this.supa.rpc<{ id: string | null } | null>('call_next');
      await this.db.refresh();
      return row?.id ? fromDb<QueueEntry>(row) : undefined;
    }
    const doc = this.db.profiles().find((p) => p.id === doctorId);
    if (!doc || doc.role !== 'doctor' || doc.hospital_id !== hospitalId) throw new NotAllowedError();
    if (this.activeFor(hospitalId, doctorId)) {
      throw new Error('Finish or flag the current patient before calling the next one.');
    }
    const next = this.lineFor(hospitalId, doctorId)[0];
    if (!next) return undefined;
    this.transition(next.id, doctorId, ['waiting'], (q, d) => {
      q.status = 'called';
      q.doctor_id = doctorId;
      q.call_count += 1;
      q.called_at = new Date().toISOString();
      const room = d.profiles.find((p) => p.id === doctorId);
      pushNotification(d, q.patient_id, `${q.token_code}, it’s your turn`, `Please go to ${room?.title ?? ''} ${room?.last_name ?? 'the doctor'}’s consulting room now.`);
      return 'Called';
    });
    return next;
  }

  async recall(entryId: string, doctorId: string): Promise<void> {
    if (this.db.remote) return this.server('recall_token', { p_entry: entryId });
    this.transition(entryId, doctorId, ['called'], (q, d) => {
      q.call_count += 1;
      q.called_at = new Date().toISOString();
      pushNotification(d, q.patient_id, `${q.token_code}, second call`, 'The doctor is waiting for you. Please come to the consulting room.');
      return 'Called again';
    });
  }

  async start(entryId: string, doctorId: string): Promise<void> {
    if (this.db.remote) return this.server('start_consult', { p_entry: entryId });
    this.transition(entryId, doctorId, ['called'], (q) => {
      q.status = 'in_consultation';
      q.started_at = new Date().toISOString();
      return 'Started consultation';
    });
  }

  async complete(entryId: string, doctorId: string, notes: string): Promise<void> {
    if (this.db.remote) return this.server('complete_consult', { p_entry: entryId, p_notes: notes.trim().slice(0, 2000) });
    this.transition(entryId, doctorId, ['in_consultation'], (q, d) => {
      q.status = 'completed';
      q.completed_at = new Date().toISOString();
      q.notes = notes.trim().slice(0, 2000) || undefined;
      const apt = d.appointments.find((a) => a.id === q.appointment_id);
      if (apt) apt.status = 'completed';
      pushNotification(d, q.patient_id, 'Consultation complete', `Thanks for visiting. Your notes for ${q.token_code} are saved to your record.`, ['in_app', 'email']);
      return 'Completed consultation';
    });
  }

  /** 12a: after two calls, a no-show; otherwise move to the back of the line. */
  async flagAbsent(entryId: string, doctorId: string): Promise<'requeued' | 'no_show'> {
    if (this.db.remote) {
      const outcome = await this.supa.rpc<'requeued' | 'no_show'>('flag_absent', { p_entry: entryId });
      await this.db.refresh();
      return outcome;
    }
    let outcome: 'requeued' | 'no_show' = 'requeued';
    this.transition(entryId, doctorId, ['called'], (q, d) => {
      if (q.call_count >= 2) {
        q.status = 'no_show';
        outcome = 'no_show';
        const apt = d.appointments.find((a) => a.id === q.appointment_id);
        if (apt) apt.status = 'no_show';
        pushNotification(d, q.patient_id, `${q.token_code} marked absent`, 'You missed two calls. Speak to the front desk to rejoin the queue.');
        return 'Marked no-show';
      }
      const max = Math.max(...d.queues.filter((x) => x.hospital_id === q.hospital_id && x.queue_date === q.queue_date).map(lineKey));
      q.status = 'waiting';
      q.sort_key = max + 1;
      pushNotification(d, q.patient_id, `${q.token_code} moved back`, 'You weren’t in the room when called, so you’ve been moved to the end of the line.');
      return 'Moved to back of line';
    });
    return outcome;
  }

  private async server(fn: string, args: Record<string, unknown>): Promise<void> {
    await this.supa.rpc(fn, args);
    await this.db.refresh();
  }

  /**
   * Every queue move goes through here: only a doctor at this facility, only
   * on their own patient (or an unassigned emergency when calling), and only
   * from the states the move makes sense from.
   */
  private transition(entryId: string, actorId: string, from: QueueStatus[], fn: (q: QueueEntry, d: DbState) => string): void {
    this.db.mutate((d) => {
      const q = d.queues.find((x) => x.id === entryId);
      if (!q) throw new Error('This token is no longer in the queue.');
      const doc = actorIn(d, actorId, 'doctor');
      if (doc.hospital_id !== q.hospital_id) throw new NotAllowedError();
      const claimable = q.status === 'waiting' && !q.doctor_id && q.queue_type === 'emergency';
      if (q.doctor_id !== doc.id && !claimable) throw new NotAllowedError('This patient is with another doctor.');
      if (!from.includes(q.status)) throw new Error('This token has moved on already. The list will refresh.');
      const action = fn(q, d);
      this.db.log(actorId, { action, entity: 'queue', entity_id: q.id, detail: q.token_code }, d);
    });
  }
}
