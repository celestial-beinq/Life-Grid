import { vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { QueueService } from './queue.service';
import { AppointmentService, SlotTakenError } from './appointment.service';
import { EmergencyService } from './emergency.service';
import { DbService } from './db.service';

const H1 = 'h-rivers-crest';
const BAKARE = 'u-dr-bakare';

/** Doctors start a consultation before finishing it, as on the desk. */
async function finish(queue: QueueService, id: string): Promise<void> {
  if (queue.entry(id)!.status === 'called') await queue.start(id, BAKARE);
  await queue.complete(id, BAKARE, '');
}

describe('Queue and booking rules', () => {
  let queue: QueueService;
  let appts: AppointmentService;
  let emergencies: EmergencyService;
  let db: DbService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    queue = TestBed.inject(QueueService);
    appts = TestBed.inject(AppointmentService);
    emergencies = TestBed.inject(EmergencyService);
    db = TestBed.inject(DbService);
    db.reset();
  });

  it('puts waiting emergency tokens ahead of regular ones', async () => {
    const line = queue.lineFor(H1, BAKARE);
    expect(line[0].queue_type).toBe('emergency');
    expect(line.slice(1).every((q) => q.queue_type === 'regular')).toBe(true);
  });

  it('does not route unassigned emergencies to non-GP doctors', async () => {
    const paed = db.profiles().find((p) => p.department_id === 'd-rivers-crest-ped')!;
    expect(queue.lineFor(H1, paed.id).some((q) => q.queue_type === 'emergency')).toBe(false);
  });

  it('refuses to call next while a consultation is in progress', async () => {
    await expect(queue.callNext(H1, BAKARE)).rejects.toThrow();
  });

  it('moves an absent patient to the back, then marks a no-show after two calls', async () => {
    await queue.complete(queue.activeFor(H1, BAKARE)!.id, BAKARE, '');
    const emg = (await queue.callNext(H1, BAKARE))!;
    expect(emg.queue_type).toBe('emergency');
    await finish(queue, emg.id);

    const called = (await queue.callNext(H1, BAKARE))!;
    expect(called.queue_type).toBe('regular');
    expect(await queue.flagAbsent(called.id, BAKARE)).toBe('requeued');
    const line = queue.lineFor(H1, BAKARE);
    expect(line[line.length - 1].id).toBe(called.id);

    // Next time they're called twice and still absent → no-show.
    while (queue.lineFor(H1, BAKARE)[0].id !== called.id) {
      const q = (await queue.callNext(H1, BAKARE))!;
      await finish(queue, q.id);
    }
    await queue.callNext(H1, BAKARE);
    expect(await queue.flagAbsent(called.id, BAKARE)).toBe('no_show');
    expect(queue.entry(called.id)!.status).toBe('no_show');
  });

  it('check-in issues the next sequential REG token', async () => {
    // Ada's visit is at 10:40 and check-in opens 2 hours before, so pin the
    // clock to 10:00 today; otherwise this fails when run after midnight.
    const d = new Date();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(d.getFullYear(), d.getMonth(), d.getDate(), 10, 0));
    try {
      const entry = await appts.checkIn('a-ada-today', 'u-ada');
      expect(entry.token_code).toBe('REG-008');
      expect((await appts.checkIn('a-ada-today', 'u-ada')).id).toBe(entry.id);
    } finally {
      vi.useRealTimers();
    }
  });

  it('rejects a double booking of the same doctor slot', async () => {
    const a = appts.get('a-ada-next')!;
    await expect(appts.book({ ...a, patient_id: 'u-pt-1', reason: 'test' }),).rejects.toThrow(SlotTakenError);
  });

  it('accepting an emergency issues an EMG token; declining suggests other hospitals', async () => {
    await emergencies.accept('e-live-1', 'u-ngozi');
    expect(emergencies.get('e-live-1')!.token_code).toBe('EMG-002');

    const req = await emergencies.submit({
      patient_id: 'u-ada', hospital_id: H1, triage_category: 'cardiac', severity: 'urgent',
      symptoms: 'chest pain', patient_lat: 4.87, patient_lng: 6.96,
    });
    await emergencies.decline(req.id, 'No ICU beds available', 'u-ngozi');
    const refs = emergencies.referralsFor(emergencies.get(req.id)!);
    expect(refs.length).toBeGreaterThan(0);
    expect(refs.some((r) => r.hospital.id === H1)).toBe(false);
    expect(refs.every((r) => r.hospital.is_intake_active && r.hospital.beds_available > 0)).toBe(true);
  });
});
