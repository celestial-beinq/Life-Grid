import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from './auth.service';
import { DbService } from './db.service';
import { DuplicateSosError, EmergencyService, SosInput } from './emergency.service';
import { HospitalService } from './hospital.service';
import { NotAllowedError } from './policy';

const H1 = 'h-rivers-crest';

describe('Public SOS (no account)', () => {
  let db: DbService;
  let auth: AuthService;
  let emergencies: EmergencyService;
  let hs: HospitalService;

  const sos = (over: Partial<SosInput> = {}): SosInput => ({
    name: 'Ife Okon', phone: '0803 111 2222', on_behalf: true, landmark: 'Opposite the market',
    hospital_id: H1, triage_category: 'breathing', severity: 'critical',
    symptoms: 'My father collapsed and is breathing fast', patient_lat: 4.87, patient_lng: 6.96, ...over,
  });

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    db = TestBed.inject(DbService);
    auth = TestBed.inject(AuthService);
    emergencies = TestBed.inject(EmergencyService);
    hs = TestBed.inject(HospitalService);
    db.reset();
  });

  it('creates a reference, a guest caller and an alert for that hospital’s staff', async () => {
    const r = await emergencies.submitSos(sos());
    expect(r.reference).toMatch(/^ER-\d+$/);
    expect(r.via_sos).toBe(true);
    expect(r.on_behalf).toBe(true);
    expect(r.caller_landmark).toBe('Opposite the market');
    const caller = hs.profile(r.patient_id)!;
    expect(caller.is_guest).toBe(true);
    expect(caller.first_name).toBe('Ife');
    expect(caller.phone_number).toBe('0803 111 2222');
    const staff = db.profiles().find((p) => p.role === 'hospital_admin' && p.hospital_id === H1)!;
    expect(db.notifications().some((n) => n.user_id === staff.id && n.title === `SOS alert ${r.reference}` && n.body.includes('0803 111 2222'))).toBe(true);
  });

  it('works without a name', async () => {
    const r = await emergencies.submitSos(sos({ name: '  ' }));
    expect(hs.profile(r.patient_id)!.first_name).toBe('Emergency');
  });

  it('needs a callable phone number and the usual details', async () => {
    await expect(emergencies.submitSos(sos({ phone: '123' }))).rejects.toThrow(/phone number/);
    await expect(emergencies.submitSos(sos({ symptoms: 'pain' }))).rejects.toThrow(/symptoms/);
    await expect(emergencies.submitSos(sos({ triage_category: 'x' }))).rejects.toThrow();
    await hs.setIntake(H1, false, 'u-sysadmin');
    await expect(emergencies.submitSos(sos())).rejects.toThrow(/isn’t taking/);
    // Nothing is left behind when a submit fails.
    expect(db.profiles().some((p) => p.is_guest)).toBe(false);
  });

  it('points a repeat alert from the same phone at the open one', async () => {
    const r = await emergencies.submitSos(sos());
    let err: unknown;
    try {
      await emergencies.submitSos(sos({ phone: '+234 803 111 2222' }));
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(DuplicateSosError);
    expect((err as DuplicateSosError).requestId).toBe(r.id);
  });

  it('flows to the triage desk: staff can accept and issue a token', async () => {
    const r = await emergencies.submitSos(sos());
    expect(emergencies.forHospital(H1).some((e) => e.id === r.id)).toBe(true);
    await emergencies.accept(r.id, 'u-ngozi');
    expect(emergencies.get(r.id)!.token_code).toMatch(/^EMG-/);
  });

  it('can be re-routed after a decline, and cancelled while pending', async () => {
    const r = await emergencies.submitSos(sos());
    await emergencies.decline(r.id, 'No emergency beds available', 'u-ngozi');
    const next = emergencies.referralsFor(emergencies.get(r.id)!)[0];
    const child = await emergencies.submitSos(sos({ hospital_id: next.hospital.id, referred_from_id: r.id }));
    expect(child.referred_from_id).toBe(r.id);
    expect(child.patient_id).toBe(r.patient_id);
    await emergencies.cancelSos(child.id);
    expect(emergencies.get(child.id)!.status).toBe('cancelled');
  });

  it('cannot cancel a signed-in patient’s request through the SOS route', async () => {
    const r = await emergencies.submit({
      patient_id: 'u-ada', hospital_id: H1, triage_category: 'cardiac', severity: 'urgent',
      symptoms: 'Tight chest for an hour', patient_lat: 4.87, patient_lng: 6.96,
    });
    await expect(emergencies.cancelSos(r.id)).rejects.toThrow(NotAllowedError);
  });

  it('guest records never sign in or block a real sign-up with that phone', async () => {
    await emergencies.submitSos(sos());
    await expect(auth.signIn('0803 111 2222', 'anything')).rejects.toThrow();
    const p = (await auth.register({
      first_name: 'Ife', last_name: 'Okon', email: 'ife@example.ng', phone_number: '0803 111 2222', password: 'correct-horse',
    }))!;
    expect(p.is_guest).toBeUndefined();
    expect((await auth.signIn('0803 111 2222', 'correct-horse')).id).toBe(p.id);
  });
});
