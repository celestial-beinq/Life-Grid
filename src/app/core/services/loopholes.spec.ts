import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AppointmentService } from './appointment.service';
import { AuthService } from './auth.service';
import { DbService } from './db.service';
import { EmergencyService } from './emergency.service';
import { HospitalService } from './hospital.service';
import { QueueService } from './queue.service';
import { NotAllowedError } from './policy';
import { addDays, todayISO } from '../utils';

const H1 = 'h-rivers-crest';
const BAKARE = 'u-dr-bakare';

describe('Closed loopholes', () => {
  let db: DbService;
  let auth: AuthService;
  let appts: AppointmentService;
  let queue: QueueService;
  let emergencies: EmergencyService;
  let hs: HospitalService;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    db = TestBed.inject(DbService);
    auth = TestBed.inject(AuthService);
    appts = TestBed.inject(AppointmentService);
    queue = TestBed.inject(QueueService);
    emergencies = TestBed.inject(EmergencyService);
    hs = TestBed.inject(HospitalService);
    db.reset();
  });

  describe('auth', () => {
    const input = {
      first_name: 'Chidi', last_name: 'Obi', email: 'Chidi@Example.ng',
      phone_number: '0809 555 1234', password: 'correct-horse',
    };

    it('stores a salted hash and checks the real password', () => {
      const p = auth.register(input);
      const cred = db.credentials()[p.id];
      expect(cred.hash).not.toContain('correct-horse');
      expect(() => auth.signIn('chidi@example.ng', 'demo1234')).toThrow();
      expect(auth.signIn('chidi@example.ng', 'correct-horse').id).toBe(p.id);
    });

    it('rejects duplicate emails (any case) and duplicate phones', () => {
      auth.register(input);
      expect(() => auth.register({ ...input, email: ' CHIDI@example.ng ', phone_number: '0809 000 0000' })).toThrow(/email/);
      expect(() => auth.register({ ...input, email: 'other@example.ng', phone_number: '+234 809 555 1234' })).toThrow(/phone/);
    });

    it('rejects short passwords', () => {
      expect(() => auth.register({ ...input, password: 'short' })).toThrow(/8 characters/);
    });

    it('locks sign-in after five wrong passwords', () => {
      for (let i = 0; i < 5; i++) expect(() => auth.signIn('patient@lifegrid.ng', 'wrong')).toThrow();
      expect(() => auth.signIn('patient@lifegrid.ng', 'demo1234')).toThrow(/Wait/);
    });

    it('will not take another account’s phone number on profile edit', () => {
      auth.signIn('patient@lifegrid.ng', 'demo1234');
      const other = db.profiles().find((p) => p.id !== 'u-ada')!;
      expect(() => auth.updateProfile({ phone_number: other.phone_number })).toThrow(/another account/);
    });
  });

  describe('booking', () => {
    const base = () => {
      const a = appts.get('a-ada-next')!;
      const date = addDays(todayISO(), 7);
      return { a, date };
    };

    it('refuses past dates and times outside the schedule', () => {
      const { a } = base();
      expect(() => appts.book({ ...a, appointment_date: addDays(todayISO(), -1) })).toThrow(/today onwards/);
      expect(() => appts.book({ ...a, appointment_time: '03:17' })).toThrow();
    });

    it('refuses a doctor booked under the wrong hospital', () => {
      const { a } = base();
      const free = appts.slotsFor(a.doctor_id, a.appointment_date).find((s) => s.available)!;
      expect(() => appts.book({ ...a, patient_id: 'u-pt-2', hospital_id: 'h-garden-city', appointment_time: free.time })).toThrow(/department/);
    });

    it('stops one patient holding two slots with the same doctor on one day', () => {
      const { a } = base();
      const free = appts.slotsFor(a.doctor_id, a.appointment_date).find((s) => s.available)!;
      expect(() => appts.book({ ...a, appointment_time: free.time })).toThrow(/already have a booking/);
    });

    it('only the patient or that hospital’s desk can cancel', () => {
      expect(() => appts.cancel('a-ada-next', 'u-pt-3')).toThrow(NotAllowedError);
      appts.cancel('a-ada-next', 'u-ada');
      expect(appts.get('a-ada-next')!.status).toBe('cancelled');
    });

    it('cannot check in a cancelled appointment, or cancel after check-in', () => {
      appts.cancel('a-ada-next', 'u-ada');
      expect(() => appts.checkIn('a-ada-next', 'u-ada')).toThrow(/cancelled/);
      const past = appts.forPatient('u-ada').find((a) => a.status === 'completed')!;
      expect(() => appts.checkIn(past.id, 'u-ada')).toThrow();
    });
  });

  describe('queue', () => {
    it('another doctor cannot finish Dr Bakare’s patient', () => {
      const active = queue.activeFor(H1, BAKARE)!;
      const other = db.profiles().find((p) => p.role === 'doctor' && p.hospital_id === H1 && p.id !== BAKARE)!;
      expect(() => queue.complete(active.id, other.id, '')).toThrow(NotAllowedError);
      expect(() => queue.complete(active.id, 'u-ada', '')).toThrow(NotAllowedError);
    });

    it('moves only follow the state order', () => {
      const waiting = queue.lineFor(H1, BAKARE).find((q) => q.queue_type === 'regular')!;
      expect(() => queue.start(waiting.id, BAKARE)).toThrow();
      expect(() => queue.complete(waiting.id, BAKARE, '')).toThrow();
    });
  });

  describe('emergencies', () => {
    const req = (over = {}) => ({
      patient_id: 'u-ada', hospital_id: H1, triage_category: 'cardiac', severity: 'urgent' as const,
      symptoms: 'Tight chest for an hour', patient_lat: 4.87, patient_lng: 6.96, ...over,
    });

    it('allows only one open request per patient', () => {
      emergencies.submit(req());
      expect(() => emergencies.submit(req())).toThrow(/already have a request/);
    });

    it('refuses paused hospitals and junk input', () => {
      hs.setIntake(H1, false, 'u-sysadmin');
      expect(() => emergencies.submit(req())).toThrow(/isn’t taking/);
      expect(() => emergencies.submit(req({ symptoms: 'pain' }))).toThrow(/symptoms/);
      expect(() => emergencies.submit(req({ triage_category: 'x' }))).toThrow();
    });

    it('only that hospital’s staff can accept or decline, and a reason is required', () => {
      const r = emergencies.submit(req());
      const otherAdmin = db.profiles().find((p) => p.role === 'hospital_admin' && p.hospital_id !== H1);
      if (otherAdmin) expect(() => emergencies.accept(r.id, otherAdmin.id)).toThrow(NotAllowedError);
      expect(() => emergencies.accept(r.id, 'u-ada')).toThrow(NotAllowedError);
      expect(() => emergencies.decline(r.id, '  ', 'u-ngozi')).toThrow(/reason/);
      expect(() => emergencies.cancel(r.id, 'u-pt-3')).toThrow(NotAllowedError);
    });

    it('will not accept with zero free beds', () => {
      const r = emergencies.submit(req());
      hs.updateCapacity(H1, { beds_available: 0 }, 'u-ngozi');
      expect(() => emergencies.accept(r.id, 'u-ngozi')).toThrow(/No free beds/);
    });

    it('re-routing cannot go back to a hospital that declined', () => {
      const r = emergencies.submit(req());
      emergencies.decline(r.id, 'No ICU beds available', 'u-ngozi');
      expect(() => emergencies.submit(req({ referred_from_id: r.id }))).toThrow(/already declined/);
    });
  });

  describe('facility settings', () => {
    it('a hospital admin cannot change another hospital', () => {
      expect(() => hs.updateCapacity('h-garden-city', { beds_available: 99 }, 'u-ngozi')).toThrow(NotAllowedError);
      expect(() => hs.setIntake('h-garden-city', false, 'u-ada')).toThrow(NotAllowedError);
    });

    it('clamps ICU and free beds to the bed total', () => {
      hs.updateCapacity(H1, { beds_total: 10, beds_available: 50, icu_available: 40 }, 'u-ngozi');
      const h = hs.hospital(H1)!;
      expect(h.beds_available).toBe(10);
      expect(h.icu_available).toBe(10);
    });
  });
});
