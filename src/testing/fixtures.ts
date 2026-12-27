/**
 * Test-only rows for unit tests. The app itself reads everything from
 * Supabase; specs load these with `DbService.useSnapshot(fixtures())`.
 * No passwords, no real people.
 */
import type { DbState, Department, DoctorSchedule, Hospital, Profile, QueueEntry } from '../app/core/models';
import { todayISO } from '../app/core/utils';

const created = '2026-01-01T08:00:00.000Z';

function hospital(id: string, name: string, city: string, lga: string, lat: number, lng: number, phone: string): Hospital {
  return {
    id, name, city, lga, address: `${name}, ${city}`, latitude: lat, longitude: lng, emergency_phone: phone,
    is_intake_active: true, beds_total: 40, beds_available: 6, icu_available: 2, created_at: created,
  };
}

function doctor(id: string, first: string, last: string, hospitalId: string, deptId: string): Profile {
  return {
    id, first_name: first, last_name: last, email: `${id}@example.test`, phone_number: '0803 000 0000',
    role: 'doctor', hospital_id: hospitalId, department_id: deptId, title: 'Dr', created_at: created,
  };
}

function patient(id: string, first: string, last: string): Profile {
  return { id, first_name: first, last_name: last, email: `${id}@example.test`, phone_number: '0803 111 1111', role: 'patient', created_at: created };
}

/** A minute-precision ISO time `min` minutes ago. */
export function minutesAgo(min: number): string {
  return new Date(Date.now() - min * 60_000).toISOString();
}

function token(
  id: string, hospitalId: string, code: string, status: QueueEntry['status'],
  extra: Partial<QueueEntry> = {},
): QueueEntry {
  const type = code.startsWith('EMG') ? 'emergency' : 'regular';
  const n = Number(code.slice(4));
  return {
    id, hospital_id: hospitalId, patient_id: 'p-segun', token_code: code, queue_type: type, token_number: n,
    queue_date: todayISO(), status, call_count: status === 'waiting' ? 0 : 1, checked_in_at: minutesAgo(90 - n), ...extra,
  };
}

/** One hospital per supported city, a doctor each, and today's queue. */
export function fixtures(): Partial<DbState> {
  const hospitals = [
    hospital('h-lagos-island', 'Lagos Island General Hospital', 'Lagos', 'Lagos Island', 6.4541, 3.3947, '+234 803 510 4100'),
    hospital('h-wuse', 'Wuse Central Teaching Hospital', 'Abuja', 'Abuja Municipal', 9.0765, 7.4651, '+234 803 612 9400'),
    hospital('h-rivers-crest', 'Rivers Crest Teaching Hospital', 'Port Harcourt', 'Obio-Akpor', 4.8156, 7.0498, '+234 803 410 2200'),
  ];
  const departments: Department[] = [
    { id: 'd-lagos-gen', hospital_id: 'h-lagos-island', name: 'General Medicine', code: 'GEN', created_at: created },
    { id: 'd-wuse-gen', hospital_id: 'h-wuse', name: 'General Medicine', code: 'GEN', created_at: created },
    { id: 'd-rivers-gen', hospital_id: 'h-rivers-crest', name: 'General Medicine', code: 'GEN', created_at: created },
  ];
  const profiles = [
    doctor('u-dr-adeleke', 'Funmi', 'Adeleke', 'h-lagos-island', 'd-lagos-gen'),
    doctor('u-dr-musa', 'Ibrahim', 'Musa', 'h-wuse', 'd-wuse-gen'),
    doctor('u-dr-bakare', 'Tunde', 'Bakare', 'h-rivers-crest', 'd-rivers-gen'),
    patient('p-segun', 'Segun', 'Adeyemi'),
  ];
  const schedules: DoctorSchedule[] = profiles
    .filter((p) => p.role === 'doctor')
    .flatMap((p) => [1, 2, 3, 4, 5].map((day) => ({
      id: `s-${p.id}-${day}`, doctor_id: p.id, day_of_week: day, start_time: '08:00', end_time: '15:00', slot_duration_minutes: 20,
    })));
  const rivers = { hospital_id: 'h-rivers-crest' };
  const bakare = { doctor_id: 'u-dr-bakare', department_id: 'd-rivers-gen' };
  const queues: QueueEntry[] = [
    token('q-r1', rivers.hospital_id, 'REG-001', 'completed', { ...bakare, called_at: minutesAgo(70), started_at: minutesAgo(69), completed_at: minutesAgo(55) }),
    token('q-r4', rivers.hospital_id, 'REG-004', 'in_consultation', { ...bakare, called_at: minutesAgo(8), started_at: minutesAgo(6) }),
    token('q-r5', rivers.hospital_id, 'REG-005', 'waiting', bakare),
    token('q-r6', rivers.hospital_id, 'REG-006', 'waiting', bakare),
    token('q-re1', rivers.hospital_id, 'EMG-001', 'waiting'),
    token('q-l2', 'h-lagos-island', 'REG-002', 'called', { doctor_id: 'u-dr-adeleke', department_id: 'd-lagos-gen', called_at: minutesAgo(1) }),
    token('q-l3', 'h-lagos-island', 'REG-003', 'waiting', { doctor_id: 'u-dr-adeleke', department_id: 'd-lagos-gen' }),
    token('q-w1', 'h-wuse', 'REG-001', 'waiting', { doctor_id: 'u-dr-musa', department_id: 'd-wuse-gen' }),
  ];
  return { hospitals, departments, profiles, schedules, queues };
}
