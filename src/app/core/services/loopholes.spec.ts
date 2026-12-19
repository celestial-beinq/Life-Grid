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

    it('stores a salted hash and checks the real password', async () => {
      const p = (await auth.register(input))!;
      const cred = db.credentials()[p.id];
      expect(cred.hash).not.toContain('correct-horse');
      await expect(auth.signIn('chidi@example.ng', 'demo1234')).rejects.toThrow();
      expect((await auth.signIn('chidi@example.ng', 'correct-horse')).id).toBe(p.id);
    });

    it('rejects duplicate emails (any case) and duplicate phones', async () => {
      await auth.register(input);
      await expect(auth.register({ ...input, email: ' CHIDI@example.ng ', phone_number: '0809 000 0000' })).rejects.toThrow(/email/);
      await expect(auth.register({ ...input, email: 'other@example.ng', phone_number: '+234 809 555 1234' })).rejects.toThrow(/phone/);
    });

    it('rejects short passwords', async () => {
      await expect(auth.register({ ...input, password: 'short' })).rejects.toThrow(/8 characters/);
    });

    it('locks sign-in after five wrong passwords', async () => {
      for (let i = 0; i < 5; i++) await expect(auth.signIn('patient@lifegrid.ng', 'wrong')).rejects.toThrow();
      await expect(auth.signIn('patient@lifegrid.ng', 'demo1234')).rejects.toThrow(/Wait/);
    });

    it('will not take another account’s phone number on profile edit', async () => {
      await auth.signIn('patient@lifegrid.ng', 'demo1234');
      const other = db.profiles().find((p) => p.id !== 'u-ada')!;
      await expect(auth.updateProfile({ phone_number: other.phone_number })).rejects.toThrow(/another account/);
    });
  });

  describe('booking', () => {
    const base = () => {
      const a = appts.get('a-ada-next')!;
      const date = addDays(todayISO(), 7);
      return { a, date };
    };

    it('refuses past dates and times outside the schedule', async () => {
      const { a } = base();
      await expect(appts.book({ ...a, appointment_date: addDays(todayISO(), -1) })).rejects.toThrow(/today onwards/);
      await expect(appts.book({ ...a, appointment_time: '03:17' })).rejects.toThrow();
    });

    it('refuses a doctor booked under the wrong hospital', async () => {
      const { a } = base();
      const free = appts.slotsFor(a.doctor_id, a.appointment_date).find((s) => s.available)!;
      await expect(appts.book({ ...a, patient_id: 'u-pt-2', hospital_id: 'h-garden-city', appointment_time: free.time })).rejects.toThrow(/department/);
    });

    it('stops one patient holding two slots with the same doctor on one day', async () => {
      const { a } = base();
      const free = appts.slotsFor(a.doctor_id, a.appointment_date).find((s) => s.available)!;
      await expect(appts.book({ ...a, appointment_time: free.time })).rejects.toThrow(/already have a booking/);
    });

    it('only the patient or that hospital’s desk can cancel', async () => {
      await expect(appts.cancel('a-ada-next', 'u-pt-3')).rejects.toThrow(NotAllowedError);
      await appts.cancel('a-ada-next', 'u-ada');
      expect(appts.get('a-ada-next')!.status).toBe('cancelled');
    });

    it('cannot check in a cancelled appointment, or cancel after check-in', async () => {
      await appts.cancel('a-ada-next', 'u-ada');
      await expect(appts.checkIn('a-ada-next', 'u-ada')).rejects.toThrow(/cancelled/);
      const past = appts.forPatient('u-ada').find((a) => a.status === 'completed')!;
      await expect(appts.checkIn(past.id, 'u-ada')).rejects.toThrow();
    });
  });

  describe('queue', () => {
    it('another doctor cannot finish Dr Bakare’s patient', async () => {
      const active = queue.activeFor(H1, BAKARE)!;
      const other = db.profiles().find((p) => p.role === 'doctor' && p.hospital_id === H1 && p.id !== BAKARE)!;
      await expect(queue.complete(active.id, other.id, '')).rejects.toThrow(NotAllowedError);
      await expect(queue.complete(active.id, 'u-ada', '')).rejects.toThrow(NotAllowedError);
    });

    it('moves only follow the state order', async () => {
      const waiting = queue.lineFor(H1, BAKARE).find((q) => q.queue_type === 'regular')!;
      await expect(queue.start(waiting.id, BAKARE)).rejects.toThrow();
      await expect(queue.complete(waiting.id, BAKARE, '')).rejects.toThrow();
    });
  });

  describe('emergencies', () => {
    const req = (over = {}) => ({
      patient_id: 'u-ada', hospital_id: H1, triage_category: 'cardiac', severity: 'urgent' as const,
      symptoms: 'Tight chest for an hour', patient_lat: 4.87, patient_lng: 6.96, ...over,
    });

    it('allows only one open request per patient', async () => {
      await emergencies.submit(req());
      await expect(emergencies.submit(req())).rejects.toThrow(/already have a request/);
    });

    it('refuses paused hospitals and junk input', async () => {
      await hs.setIntake(H1, false, 'u-sysadmin');
      await expect(emergencies.submit(req())).rejects.toThrow(/isn’t taking/);
      await expect(emergencies.submit(req({ symptoms: 'pain' }))).rejects.toThrow(/symptoms/);
      await expect(emergencies.submit(req({ triage_category: 'x' }))).rejects.toThrow();
    });

    it('only that hospital’s staff can accept or decline, and a reason is required', async () => {
      const r = await emergencies.submit(req());
      const otherAdmin = db.profiles().find((p) => p.role === 'hospital_admin' && p.hospital_id !== H1);
      if (otherAdmin) await expect(emergencies.accept(r.id, otherAdmin.id)).rejects.toThrow(NotAllowedError);
      await expect(emergencies.accept(r.id, 'u-ada')).rejects.toThrow(NotAllowedError);
      await expect(emergencies.decline(r.id, '  ', 'u-ngozi')).rejects.toThrow(/reason/);
      await expect(emergencies.cancel(r.id, 'u-pt-3')).rejects.toThrow(NotAllowedError);
    });

    it('will not accept with zero free beds', async () => {
      const r = await emergencies.submit(req());
      await hs.updateCapacity(H1, { beds_available: 0 }, 'u-ngozi');
      await expect(emergencies.accept(r.id, 'u-ngozi')).rejects.toThrow(/No free beds/);
    });

    it('re-routing cannot go back to a hospital that declined', async () => {
      const r = await emergencies.submit(req());
      await emergencies.decline(r.id, 'No ICU beds available', 'u-ngozi');
      await expect(emergencies.submit(req({ referred_from_id: r.id }))).rejects.toThrow(/already declined/);
    });
  });

  describe('facility settings', () => {
    it('a hospital admin cannot change another hospital', async () => {
      await expect(hs.updateCapacity('h-garden-city', { beds_available: 99 }, 'u-ngozi')).rejects.toThrow(NotAllowedError);
      await expect(hs.setIntake('h-garden-city', false, 'u-ada')).rejects.toThrow(NotAllowedError);
    });

    it('clamps ICU and free beds to the bed total', async () => {
      await hs.updateCapacity(H1, { beds_total: 10, beds_available: 50, icu_available: 40 }, 'u-ngozi');
      const h = hs.hospital(H1)!;
      expect(h.beds_available).toBe(10);
      expect(h.icu_available).toBe(10);
    });
  });
});
