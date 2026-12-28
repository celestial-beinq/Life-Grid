import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { DbService } from './db.service';
import { SupabaseService } from './supabase.service';
import { QueueService } from './queue.service';
import { AppointmentService } from './appointment.service';
import { HospitalService, bedsAge, onlyLga } from './hospital.service';
import { EmergencyService } from './emergency.service';
import { AuthService, passwordProblem, tempPassword } from './auth.service';
import { fixtures } from '../../../testing/fixtures';
import { addDays, todayISO } from '../utils';
import { LGAS, lgasFor } from '../lga';

/**
 * The rules that protect data (who may book, cancel, accept…) run in the
 * database functions. These tests cover what the browser does itself: reading
 * the line, checking input before sending, and calling the right function.
 */
describe('services', () => {
  let rpc: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    localStorage.clear();
    rpc = vi.fn(async () => null);
    TestBed.configureTestingModule({
      providers: [{ provide: SupabaseService, useValue: { enabled: false, available: false, rpc, load: async () => null, db: async () => { throw new Error('offline'); } } }],
    });
    TestBed.inject(DbService).useSnapshot(fixtures());
  });

  describe('queue', () => {
    it('puts emergencies first, then the doctor’s own tokens in order', () => {
      const line = TestBed.inject(QueueService).lineFor('h-rivers-crest', 'u-dr-bakare');
      expect(line.map((q) => q.token_code)).toEqual(['EMG-001', 'REG-005', 'REG-006']);
    });

    it('gives each waiting token its place and a wait estimate', () => {
      const queue = TestBed.inject(QueueService);
      const s = queue.standing(queue.entry('q-r6')!);
      expect(s.ahead).toBe(2);
      expect(s.position).toBe(3);
      expect(s.waitMin).toBeGreaterThan(0);
      expect(queue.standing(queue.entry('q-r4')!).position).toBe(0); // already in the room
    });

    it('sends queue moves to the database', async () => {
      const queue = TestBed.inject(QueueService);
      await queue.complete('q-r4', '  rest and fluids  ');
      expect(rpc).toHaveBeenCalledWith('complete_consult', { p_entry: 'q-r4', p_notes: 'rest and fluids' });
      await queue.callNext();
      expect(rpc).toHaveBeenCalledWith('call_next');
    });
  });

  describe('hospitals by local government', () => {
    const near = (id: string, lga: string, beds = 5, intake = true) => ({
      hospital: { ...fixtures().hospitals![0], id, lga, beds_available: beds, is_intake_active: intake }, km: 1, minutes: 3,
    });
    const ids = (list: ReturnType<typeof near>[], lga: string) => onlyLga(list, lga).map((n) => n.hospital.id);

    it('keeps only the chosen area, full hospitals there included', () => {
      expect(ids([near('a', 'Ijebu Ode'), near('b', 'Ijebu Ode', 0), near('c', 'Sagamu')], 'Ijebu Ode')).toEqual(['a', 'b']);
    });

    it('shows every hospital when no area is chosen or none there can take emergencies', () => {
      const list = [near('a', 'Ijebu Ode', 0), near('b', 'Ijebu Ode', 5, false), near('c', 'Sagamu')];
      expect(ids(list, 'Ijebu Ode')).toEqual(['a', 'b', 'c']);
      expect(ids(list, 'Ifo')).toEqual(['a', 'b', 'c']);
      expect(ids(list, '')).toEqual(['a', 'b', 'c']);
    });
  });

  describe('bed counts', () => {
    const now = Date.parse('2026-12-27T12:00:00Z');
    const at = (hoursAgo: number) => ({ beds_updated_at: new Date(now - hoursAgo * 3_600_000).toISOString() });

    it('warns once a count is over 12 hours old, or was never updated', () => {
      expect(bedsAge(at(1), now)).toEqual({ text: '1 h ago', stale: false });
      expect(bedsAge(at(12), now).stale).toBe(false);
      expect(bedsAge(at(13), now)).toEqual({ text: '13 h ago', stale: true });
      expect(bedsAge({}, now)).toEqual({ text: 'No update yet', stale: true });
    });

    it('sends one-bed changes to the database', async () => {
      await TestBed.inject(HospitalService).adjustBeds('h-rivers-crest', -1);
      expect(rpc).toHaveBeenCalledWith('adjust_beds', { p_hospital: 'h-rivers-crest', p_change: -1 });
    });
  });

  describe('booking', () => {
    const nextWeekday = () => {
      let d = addDays(todayISO(), 1);
      while ([0, 6].includes(new Date(d + 'T00:00:00').getDay())) d = addDays(d, 1);
      return d;
    };
    const input = (patch: Record<string, string> = {}) => ({
      patient_id: 'p-segun', hospital_id: 'h-rivers-crest', department_id: 'd-rivers-gen', doctor_id: 'u-dr-bakare',
      appointment_date: nextWeekday(), appointment_time: '08:20', reason: 'Check-up', ...patch,
    });

    it('refuses past dates and times outside the schedule without calling the server', async () => {
      const appts = TestBed.inject(AppointmentService);
      await expect(appts.book(input({ appointment_date: addDays(todayISO(), -1) }))).rejects.toThrow(/today onwards/);
      await expect(appts.book(input({ appointment_time: '08:10' }))).rejects.toThrow(/schedule/);
      await expect(appts.book(input({ appointment_time: '16:00' }))).rejects.toThrow(/schedule/);
      expect(rpc).not.toHaveBeenCalled();
    });

    it('books a listed slot through the database', async () => {
      rpc.mockResolvedValueOnce({ id: 'a1', appointment_time: '08:20' });
      const a = await TestBed.inject(AppointmentService).book(input());
      expect(rpc).toHaveBeenCalledWith('book_appointment', expect.objectContaining({ p_doctor: 'u-dr-bakare', p_time: '08:20' }));
      expect(a.id).toBe('a1');
    });
  });

  describe('emergencies', () => {
    const sos = (patch: Record<string, unknown> = {}) => ({
      name: 'Ada', phone: '0803 123 4567', on_behalf: false, landmark: '', hospital_id: 'h-rivers-crest',
      triage_category: 'breathing', severity: 'critical' as const, symptoms: 'Short of breath for an hour',
      patient_lat: 4.8, patient_lng: 7.0, ...patch,
    });

    it('rejects junk input and a missing callback number before sending', async () => {
      const em = TestBed.inject(EmergencyService);
      await expect(em.submitSos(sos({ phone: '12' }))).rejects.toThrow(/phone number/);
      await expect(em.submitSos(sos({ symptoms: 'pain' }))).rejects.toThrow(/symptoms/);
      await expect(em.submitSos(sos({ triage_category: 'x' }))).rejects.toThrow(/kind of emergency/);
      await expect(em.submitSos(sos({ patient_lat: 200 }))).rejects.toThrow(/location/);
      expect(rpc).not.toHaveBeenCalled();
    });

    it('needs a reason to decline', async () => {
      const em = TestBed.inject(EmergencyService);
      await expect(em.decline('e1', '   ')).rejects.toThrow(/reason/);
      await em.decline('e1', 'No ICU bed');
      expect(rpc).toHaveBeenCalledWith('decline_emergency', { p_id: 'e1', p_reason: 'No ICU bed' });
    });
  });

  describe('registration', () => {
    const reg = (password: string) => ({
      first_name: 'Ada', last_name: 'Okafor', email: 'ada.okafor@example.test', phone_number: '0803 123 4567', password,
    });

    it('refuses short, guessable or email-based passwords', async () => {
      const auth = TestBed.inject(AuthService);
      await expect(auth.register(reg('short1'))).rejects.toThrow(/at least 8/);
      await expect(auth.register(reg('password'))).rejects.toThrow(/too easy/);
      await expect(auth.register(reg('aaaaaaaaaa'))).rejects.toThrow(/too easy/);
      await expect(auth.register(reg('ada.okafor-2026'))).rejects.toThrow(/email name/);
      expect(rpc).not.toHaveBeenCalled();
    });
  });

  describe('staff accounts', () => {
    const staff = (patch: Record<string, string> = {}) => ({
      first_name: 'Kemi', last_name: 'Ade', email: 'kemi.ade@example.test', phone_number: '0803 222 3344',
      password: 'Harbour-lamp-42', role: 'doctor' as const, hospital_id: 'h-lagos-island', department_id: 'd-lagos-gen', ...patch,
    });

    it('checks the form before asking the server to create the login', async () => {
      const auth = TestBed.inject(AuthService);
      await expect(auth.createStaffAccount(staff({ email: 'nope' }))).rejects.toThrow(/valid email/);
      await expect(auth.createStaffAccount(staff({ hospital_id: '' }))).rejects.toThrow(/hospital/);
      await expect(auth.createStaffAccount(staff({ department_id: '' }))).rejects.toThrow(/department/);
      await expect(auth.createStaffAccount(staff({ password: '12345678' }))).rejects.toThrow(/too easy/);
      await expect(auth.createStaffAccount(staff({ password: 'kemi.ade-99' }))).rejects.toThrow(/email name/);
    });

    it('checks a reset password before asking the server', async () => {
      const auth = TestBed.inject(AuthService);
      await expect(auth.resetStaffPassword('u-dr-musa', 'ibrahim.musa@example.test', 'short')).rejects.toThrow(/at least 8/);
      await expect(auth.resetStaffPassword('u-dr-musa', 'ibrahim.musa@example.test', 'password123')).rejects.toThrow(/too easy/);
    });

    it('patients: asks for a reset link without revealing who has an account', async () => {
      const auth = TestBed.inject(AuthService);
      await expect(auth.requestPasswordReset('not-an-email')).rejects.toThrow(/valid email/);

      const resetPasswordForEmail = vi.fn(async () => ({ error: { status: 400, message: 'User not found' } }));
      (TestBed.inject(SupabaseService) as unknown as { db: () => Promise<unknown> }).db = async () => ({ auth: { resetPasswordForEmail } });
      await expect(auth.requestPasswordReset('  Ada@Example.test ')).resolves.toBeUndefined();
      expect(resetPasswordForEmail).toHaveBeenCalledWith('ada@example.test', { redirectTo: `${location.origin}/reset-password` });

      resetPasswordForEmail.mockResolvedValueOnce({ error: { status: 429, message: 'rate limit' } });
      await expect(auth.requestPasswordReset('ada@example.test')).rejects.toThrow(/Too many/);
    });

    it('patients: a new password needs a valid reset link', async () => {
      const auth = TestBed.inject(AuthService);
      expect(auth.recovering()).toBe(false);
      await expect(auth.resetPassword('Harbour-lamp-42')).rejects.toThrow(/expired/);
    });

    it('generates strong temporary passwords', () => {
      const a = tempPassword();
      expect(a).toMatch(/^[A-Za-z2-9]{4}-[A-Za-z2-9]{4}-[A-Za-z2-9]{4}$/);
      expect(a).not.toMatch(/[01lIO]/);
      expect(passwordProblem(a)).toBeNull();
      expect(tempPassword()).not.toBe(a);
    });

    it('switches access off through the database', async () => {
      await TestBed.inject(AuthService).setAccountActive('u-dr-musa', false);
      expect(rpc).toHaveBeenCalledWith('set_account_active', { p_user: 'u-dr-musa', p_active: false });
    });

    it('rates passwords the same way everywhere', () => {
      expect(passwordProblem('short')).toMatch(/at least 8/);
      expect(passwordProblem('x'.repeat(73))).toMatch(/at most 72/);
      expect(passwordProblem('Harbour-lamp-42', 'kemi@example.test')).toBeNull();
    });
  });

  describe('local government areas', () => {
    it('lists the LGAs for each city', () => {
      expect(LGAS.Lagos.length).toBe(20);
      expect(LGAS.Abuja.length).toBe(6);
      expect(lgasFor('port harcourt')).toContain('Obio-Akpor');
      expect(LGAS.Ogun.length).toBe(20);
      expect(lgasFor('ogun')).toContain('Ado-Odo/Ota');
      expect(lgasFor('Kano')).toEqual([]);
    });

    it('sends the LGA when the admin sets it', async () => {
      const { HospitalService } = await import('./hospital.service');
      await TestBed.inject(HospitalService).setHospitalLga('h-wuse', 'Bwari');
      expect(rpc).toHaveBeenCalledWith('set_hospital_lga', { p_hospital: 'h-wuse', p_lga: 'Bwari' });
    });
  });

  describe('admin edits', () => {
    it('sends every hospital detail to the database', async () => {
      const { HospitalService } = await import('./hospital.service');
      await TestBed.inject(HospitalService).updateHospital('h-wuse', {
        name: 'Wuse Central', address: '88 Aminu Kano Crescent', city: 'Abuja', lga: 'Abuja Municipal',
        latitude: 9.07, longitude: 7.47, emergency_phone: '+234 803 612 9400', beds_total: 50, beds_available: 12, icu_available: 3,
      });
      expect(rpc).toHaveBeenCalledWith('admin_update_hospital', expect.objectContaining({
        p_hospital: 'h-wuse', p_name: 'Wuse Central', p_lga: 'Abuja Municipal', p_beds_available: 12, p_icu_available: 3,
      }));
    });

    it('checks staff details before sending them', async () => {
      const auth = TestBed.inject(AuthService);
      const ok = { first_name: 'Ibrahim', last_name: 'Musa', phone_number: '0803 444 5566', hospital_id: 'h-wuse', department_id: 'd-wuse-gen' };
      await expect(auth.updateStaff('u-dr-musa', { ...ok, phone_number: '12' })).rejects.toThrow(/phone/);
      await expect(auth.updateStaff('u-dr-musa', { ...ok, first_name: ' ' })).rejects.toThrow(/name/);
      expect(rpc).not.toHaveBeenCalled();
      await auth.updateStaff('u-dr-musa', ok);
      expect(rpc).toHaveBeenCalledWith('admin_update_staff', expect.objectContaining({ p_user: 'u-dr-musa', p_hospital: 'h-wuse', p_department: 'd-wuse-gen' }));
    });
  });
});
