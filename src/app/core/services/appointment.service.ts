import { Injectable, inject } from '@angular/core';
import { DbService, fromDb } from './db.service';
import { SupabaseService } from './supabase.service';
import { SlotTakenError } from '../errors';
import { Appointment, QueueEntry } from '../models';
import { addDays, hhmm, minutesOf, pad, prettyTime, todayISO, uid } from '../utils';
import { NotAllowedError, actorIn, ownerOrDesk } from './policy';

/** How far ahead patients can book. */
export const BOOKING_WINDOW_DAYS = 60;
/** Upcoming bookings one patient may hold at once (stops slot hoarding). */
export const MAX_ACTIVE_BOOKINGS = 5;
/** Earliest check-in before the appointment time. */
export const CHECKIN_EARLY_MIN = 120;
const ACTIVE = ['scheduled', 'confirmed'];
import { pushNotification } from './notify';
import { fullName } from './hospital.service';

export interface Slot {
  time: string;
  available: boolean;
}

export { SlotTakenError };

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
  private readonly supa = inject(SupabaseService);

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
    // With Supabase, other patients' bookings aren't readable, so use the
    // anonymous list of taken slots instead.
    const taken = new Set(
      this.db.remote
        ? this.db.bookedSlots().filter((b) => b.doctor_id === doctorId && b.appointment_date === date).map((b) => b.appointment_time)
        : this.db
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
  async book(input: BookingInput): Promise<Appointment> {
    let created: Appointment | undefined;
    // Validated against the live slot list before the write, so a past,
    // off-schedule or made-up time can never be stored.
    const today = todayISO();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.appointment_date) || input.appointment_date < today) {
      throw new Error('Pick a date from today onwards.');
    }
    if (input.appointment_date > addDays(today, BOOKING_WINDOW_DAYS)) {
      throw new Error(`Bookings open up to ${BOOKING_WINDOW_DAYS} days ahead. Pick an earlier date.`);
    }
    const slot = this.slotsFor(input.doctor_id, input.appointment_date).find((s) => s.time === input.appointment_time);
    if (!slot) throw new Error('That time isn’t in the doctor’s schedule. Pick one of the listed slots.');
    if (!slot.available) throw new SlotTakenError();
    const reason = (input.reason ?? '').trim().slice(0, 500);
    if (this.db.remote) {
      const row = await this.supa.rpc<unknown>('book_appointment', {
        p_hospital: input.hospital_id, p_department: input.department_id, p_doctor: input.doctor_id,
        p_date: input.appointment_date, p_time: input.appointment_time, p_reason: reason,
      });
      await this.db.refresh();
      return fromDb<Appointment>(row);
    }
    this.db.mutate((d) => {
      actorIn(d, input.patient_id, 'patient');
      const doctor = d.profiles.find((p) => p.id === input.doctor_id && p.role === 'doctor');
      const dept = d.departments.find((x) => x.id === input.department_id);
      if (!doctor || !dept || doctor.department_id !== dept.id || doctor.hospital_id !== input.hospital_id || dept.hospital_id !== input.hospital_id) {
        throw new Error('This doctor doesn’t work in that department. Start the booking again.');
      }
      const mine = d.appointments.filter((a) => a.patient_id === input.patient_id && ACTIVE.includes(a.status) && a.appointment_date >= today);
      if (mine.some((a) => a.appointment_date === input.appointment_date && a.appointment_time === input.appointment_time)) {
        throw new Error('You already have an appointment at this time. Pick another slot.');
      }
      if (mine.some((a) => a.doctor_id === input.doctor_id && a.appointment_date === input.appointment_date)) {
        throw new Error('You already have a booking with this doctor on that day. Open it from My appointments.');
      }
      if (mine.length >= MAX_ACTIVE_BOOKINGS) {
        throw new Error(`You can hold up to ${MAX_ACTIVE_BOOKINGS} upcoming appointments. Cancel one you no longer need, then book again.`);
      }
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

      created = { ...input, reason, id: uid(), status: 'confirmed', booking_reference: ref, created_at: new Date().toISOString() };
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

  async cancel(id: string, actorId: string): Promise<void> {
    if (this.db.remote) {
      await this.supa.rpc('cancel_appointment', { p_id: id });
      return this.db.refresh();
    }
    this.db.mutate((d) => {
      const a = d.appointments.find((x) => x.id === id);
      if (!a) throw new Error('This appointment no longer exists.');
      ownerOrDesk(d, actorId, a.patient_id, a.hospital_id);
      if (!ACTIVE.includes(a.status)) throw new Error('Only upcoming appointments can be cancelled.');
      if (a.appointment_date < todayISO()) throw new Error('This appointment has already passed.');
      if (d.queues.some((q) => q.appointment_id === a.id)) {
        throw new Error('You’re already checked in. Speak to the front desk if you need to leave the queue.');
      }
      a.status = 'cancelled';
      pushNotification(d, a.patient_id, 'Appointment cancelled', `${a.booking_reference} has been cancelled. The slot is free for someone else.`, ['in_app', 'email']);
      this.db.log(actorId, { action: 'Cancelled appointment', entity: 'appointment', entity_id: a.id, detail: a.booking_reference }, d);
    });
  }

  /** FR-05: validate arrival and activate a position in the live queue. */
  async checkIn(appointmentId: string, actorId: string): Promise<QueueEntry> {
    if (this.db.remote) {
      const row = await this.supa.rpc<unknown>('check_in', { p_appointment: appointmentId });
      await this.db.refresh();
      return fromDb<QueueEntry>(row);
    }
    let entry: QueueEntry | undefined;
    this.db.mutate((d) => {
      const a = d.appointments.find((x) => x.id === appointmentId);
      if (!a) throw new Error('This appointment no longer exists.');
      ownerOrDesk(d, actorId, a.patient_id, a.hospital_id);
      const existing = d.queues.find((q) => q.appointment_id === a.id);
      if (existing) {
        entry = existing;
        return;
      }
      if (!ACTIVE.includes(a.status)) throw new Error('This appointment was cancelled or has ended, so it can’t be checked in.');
      const today = todayISO();
      if (a.appointment_date !== today) throw new Error('Check-in opens on the day of your appointment.');
      const now = new Date();
      if (minutesOf(a.appointment_time) - (now.getHours() * 60 + now.getMinutes()) > CHECKIN_EARLY_MIN) {
        throw new Error('Check-in opens 2 hours before your appointment time. Come back a little later.');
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
