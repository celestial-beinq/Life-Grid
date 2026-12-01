import { Injectable, inject } from '@angular/core';
import { DbService } from './db.service';
import { Appointment, QueueEntry } from '../models';
import { hhmm, minutesOf, pad, prettyTime, todayISO, uid } from '../utils';
import { pushNotification } from './notify';
import { fullName } from './hospital.service';

export interface Slot {
  time: string;
  available: boolean;
}

export class SlotTakenError extends Error {
  constructor() {
    super('Someone booked this time a moment ago. Pick another slot.');
  }
}

export interface BookingInput {
  patient_id: string;
  hospital_id: string;
  department_id: string;
  doctor_id: string;
  appointment_date: string;
  appointment_time: string;
  reason: string;
}

/** Appointment Manager (1.6.1) — booking, double-booking guard, check-in. */
@Injectable({ providedIn: 'root' })
export class AppointmentService {
  private readonly db = inject(DbService);

  forPatient(patientId: string): Appointment[] {
    return this.db
      .appointments()
      .filter((a) => a.patient_id === patientId)
      .sort((a, b) => (a.appointment_date + a.appointment_time).localeCompare(b.appointment_date + b.appointment_time));
  }

  get(id: string): Appointment | undefined {
    return this.db.appointments().find((a) => a.id === id);
  }

  slotsFor(doctorId: string, date: string): Slot[] {
    const dow = new Date(date + 'T00:00:00').getDay();
    const sched = this.db.schedules().find((s) => s.doctor_id === doctorId && s.day_of_week === dow);
    if (!sched) return [];
    const taken = new Set(
      this.db
        .appointments()
        .filter((a) => a.doctor_id === doctorId && a.appointment_date === date && a.status !== 'cancelled')
        .map((a) => a.appointment_time),
    );
    const isToday = date === todayISO();
    const nowMins = new Date().getHours() * 60 + new Date().getMinutes();
    const slots: Slot[] = [];
    for (let m = minutesOf(sched.start_time); m + sched.slot_duration_minutes <= minutesOf(sched.end_time); m += sched.slot_duration_minutes) {
      const time = hhmm(m);
      slots.push({ time, available: !taken.has(time) && !(isToday && m <= nowMins + 15) });
    }
    return slots;
  }

  /**
   * Books atomically: the slot is re-checked inside the same write, which is
   * the client-side twin of the database-level unique constraint (FR-03).
   */
  book(input: BookingInput): Appointment {
    let created: Appointment | undefined;
    this.db.mutate((d) => {
      const clash = d.appointments.some(
        (a) =>
          a.doctor_id === input.doctor_id &&
          a.appointment_date === input.appointment_date &&
          a.appointment_time === input.appointment_time &&
          a.status !== 'cancelled',
      );
      if (clash) throw new SlotTakenError();

      const refs = new Set(d.appointments.map((a) => a.booking_reference));
      let ref: string;
      do ref = `APT-${1000 + Math.floor(Math.random() * 9000)}`;
      while (refs.has(ref));

      created = { ...input, id: uid(), status: 'confirmed', booking_reference: ref, created_at: new Date().toISOString() };
      d.appointments.push(created);

      const doc = d.profiles.find((p) => p.id === input.doctor_id);
      const hosp = d.hospitals.find((h) => h.id === input.hospital_id);
      pushNotification(
        d, input.patient_id, 'Appointment confirmed',
        `${ref} with ${fullName(doc)} at ${hosp?.name} on ${input.appointment_date}, ${prettyTime(input.appointment_time)}. Check in when you arrive to get your queue token.`,
        ['in_app', 'sms', 'email'],
      );
      this.db.log(input.patient_id, { action: 'Booked appointment', entity: 'appointment', entity_id: created.id, detail: ref }, d);
    });
    return created!;
  }

  cancel(id: string, actorId: string): void {
    this.db.mutate((d) => {
      const a = d.appointments.find((x) => x.id === id);
      if (!a || !['scheduled', 'confirmed'].includes(a.status)) return;
      a.status = 'cancelled';
      pushNotification(d, a.patient_id, 'Appointment cancelled', `${a.booking_reference} has been cancelled. The slot is free for someone else.`, ['in_app', 'email']);
      this.db.log(actorId, { action: 'Cancelled appointment', entity: 'appointment', entity_id: a.id, detail: a.booking_reference }, d);
    });
  }

  /** FR-05: validate arrival and activate a position in the live queue. */
  checkIn(appointmentId: string, actorId: string): QueueEntry {
    let entry: QueueEntry | undefined;
    this.db.mutate((d) => {
      const a = d.appointments.find((x) => x.id === appointmentId);
      if (!a) throw new Error('This appointment no longer exists.');
      const today = todayISO();
      if (a.appointment_date !== today) throw new Error('Check-in opens on the day of your appointment.');
      const existing = d.queues.find((q) => q.appointment_id === a.id);
      if (existing) {
        entry = existing;
        return;
      }
      const n =
        Math.max(0, ...d.queues.filter((q) => q.hospital_id === a.hospital_id && q.queue_date === today && q.queue_type === 'regular').map((q) => q.token_number)) + 1;
      entry = {
        id: uid(), hospital_id: a.hospital_id, department_id: a.department_id, doctor_id: a.doctor_id,
        appointment_id: a.id, patient_id: a.patient_id, token_code: `REG-${pad(n)}`, queue_type: 'regular',
        token_number: n, queue_date: today, status: 'waiting', call_count: 0, checked_in_at: new Date().toISOString(),
      };
      d.queues.push(entry);
      a.status = 'confirmed';
      pushNotification(d, a.patient_id, `You’re checked in: ${entry.token_code}`, 'Keep this page open. We’ll alert you when the doctor calls your token.');
      this.db.log(actorId, { action: 'Checked in', entity: 'queue', entity_id: entry.id, detail: `${a.booking_reference}, token ${entry.token_code}` }, d);
    });
    return entry!;
  }
}
