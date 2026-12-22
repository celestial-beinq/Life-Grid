import { Injectable, inject } from '@angular/core';
import { DbService, fromDb } from './db.service';
import { SupabaseService } from './supabase.service';
import { SlotTakenError } from '../errors';
import { Appointment, QueueEntry } from '../models';
import { addDays, hhmm, minutesOf, todayISO } from '../utils';

/** How far ahead patients can book. */
export const BOOKING_WINDOW_DAYS = 60;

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
    // Other patients' bookings aren't readable, so use the anonymous list of taken slots.
    const taken = new Set(
      this.db.bookedSlots().filter((b) => b.doctor_id === doctorId && b.appointment_date === date).map((b) => b.appointment_time),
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
   * Books through the server, which re-checks the slot in the same transaction
   * as the database-level unique constraint (FR-03).
   */
  async book(input: BookingInput): Promise<Appointment> {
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
    const row = await this.supa.rpc<unknown>('book_appointment', {
      p_hospital: input.hospital_id, p_department: input.department_id, p_doctor: input.doctor_id,
      p_date: input.appointment_date, p_time: input.appointment_time, p_reason: reason,
    });
    await this.db.refresh();
    return fromDb<Appointment>(row);
  }

  async cancel(id: string): Promise<void> {
    await this.supa.rpc('cancel_appointment', { p_id: id });
    return this.db.refresh();
  }

  /** FR-05: validate arrival and activate a position in the live queue. */
  async checkIn(appointmentId: string): Promise<QueueEntry> {
    const row = await this.supa.rpc<unknown>('check_in', { p_appointment: appointmentId });
    await this.db.refresh();
    return fromDb<QueueEntry>(row);
  }
}
