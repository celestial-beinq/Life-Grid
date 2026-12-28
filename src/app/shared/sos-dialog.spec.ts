import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { SosDialogComponent } from './sos-dialog';
import { SosService } from './sos';
import { vi } from 'vitest';
import { DbService } from '../core/services/db.service';
import { SupabaseService } from '../core/services/supabase.service';
import { fixtures } from '../../testing/fixtures';

/** Stands in for the database: answers submit_sos and sos_status. */
async function fakeRpc(fn: string, args: Record<string, unknown> = {}): Promise<unknown> {
  const request = {
    id: '00000000-0000-4000-8000-000000000001', patient_id: 'guest-1', hospital_id: args['p_hospital'], triage_category: args['p_category'],
    severity: args['p_severity'], symptoms: args['p_symptoms'], patient_lat: args['p_lat'], patient_lng: args['p_lng'],
    status: 'pending', created_at: new Date().toISOString(),
  };
  if (fn === 'submit_sos') return { request, key: 'a'.repeat(32) };
  return null;
}

describe('SosDialog', () => {
  beforeEach(() => localStorage.clear());

  const tick = () => new Promise((r) => setTimeout(r));

  async function open() {
    TestBed.configureTestingModule({
      imports: [SosDialogComponent],
      providers: [
        provideRouter([]),
        { provide: SupabaseService, useValue: { enabled: false, available: false, rpc: vi.fn(fakeRpc), load: async () => null } },
      ],
    });
    TestBed.inject(DbService).useSnapshot(fixtures());
    const f = TestBed.createComponent(SosDialogComponent);
    TestBed.inject(SosService).open();
    await f.whenStable();
    const el = f.nativeElement as HTMLElement;
    const click = async (sel: string) => {
      (el.querySelector(sel) as HTMLElement).click();
      await f.whenStable();
    };
    const type = async (sel: string, v: string) => {
      const i = el.querySelector(sel) as HTMLInputElement;
      i.value = v;
      i.dispatchEvent(new Event('input'));
      await f.whenStable();
    };
    const heading = () => el.querySelector('.prog-t')?.textContent?.replace(/\s+/g, ' ').trim();
    const filled = () => el.querySelectorAll('.prog-bar span.on').length;
    const go = () => el.querySelector('.sos-foot .btn-go') as HTMLButtonElement;
    return { f, el, click, type, heading, filled, go };
  }

  it('shows one step at a time with a progress bar and option cards', async () => {
    const { el, click, type, heading, filled, go } = await open();
    expect(heading()).toContain('Step 1 of 3');
    expect(heading()).toContain('What’s happening?');
    expect(filled()).toBe(1);
    expect(el.querySelectorAll('.card-opt').length).toBe(8 + 3);

    go().click(); // nothing chosen yet
    await tick();
    expect(heading()).toContain('Step 1 of 3');
    expect(el.querySelector('.err')).toBeTruthy();

    await click('.card-opt[role="radio"]');
    expect(el.querySelector('.card-opt')?.getAttribute('aria-checked')).toBe('true');
    await click('.sev-critical');
    await type('#sos-desc', 'Collapsed and breathing fast');
    go().click();
    await tick();
    expect(heading()).toContain('Step 2 of 3');
    expect(filled()).toBe(2);
    expect(el.querySelector('.card-opt[aria-checked="true"] .co-txt b')?.textContent?.length).toBeGreaterThan(3);

    go().click();
    await tick();
    expect(heading()).toContain('Step 3 of 3');
    expect(go().textContent).toContain('Send SOS alert');

    go().click(); // no phone yet
    await tick();
    expect(el.querySelector('#sos-phone')?.classList).toContain('is-invalid');

    await type('#sos-phone', '0803 123 4567');
    go().click();
    await tick();
    expect(el.querySelector('.sos-done h3')?.textContent).toContain('Alert sent to');
    expect(el.querySelector('.prog')).toBeNull();
  });

  it('shows only the caller’s local government and tells the team which one', async () => {
    const { f, el, click, type, go } = await open();
    const base = fixtures().hospitals![0];
    // Same map pin for all, as when an admin leaves the default location.
    const at = (id: string, city: string, lga: string, beds = 5) => ({ ...base, id, name: `Hospital ${id}`, city, lga, beds_available: beds });
    TestBed.inject(DbService).useSnapshot({
      hospitals: [at('lagos', 'Lagos', 'Ikeja'), at('abk', 'Ogun', 'Abeokuta South'), at('ijebu', 'Ogun', 'Ijebu Ode'), at('full', 'Ogun', 'Sagamu', 0)],
    });
    await click('.card-opt[role="radio"]');
    await click('.sev-critical');
    await type('#sos-desc', 'Collapsed and breathing fast');
    go().click();
    await tick();
    const pick = async (v: string) => {
      const s = el.querySelector('#sos-lga') as HTMLSelectElement;
      s.value = v;
      s.dispatchEvent(new Event('change'));
      await f.whenStable();
    };
    const target = () => el.querySelector('[aria-label="Hospital"] .card-opt[aria-checked="true"]')!.textContent!;
    await pick('Ijebu Ode');
    expect(target()).toContain('Hospital ijebu');
    expect(target()).toContain('Ijebu Ode, 5 beds free');
    expect(target()).not.toContain('km');
    expect(el.querySelectorAll('[aria-label="Hospital"] .card-opt').length).toBe(1);
    expect(el.querySelector('.more')).toBeNull(); // nothing from other areas to choose

    await pick('Sagamu'); // its only hospital is full: stay in Ogun and say so
    expect(target()).toContain('Hospital abk');
    expect(el.querySelector('#sos-lga-note')!.textContent).toContain('No hospital in Sagamu');

    await pick('Ijebu Ode');
    await type('#sos-landmark', 'By the market');
    go().click();
    await tick();
    await type('#sos-phone', '0803 123 4567');
    go().click();
    await tick();
    expect(TestBed.inject(SupabaseService).rpc).toHaveBeenCalledWith(
      'submit_sos', expect.objectContaining({ p_hospital: 'ijebu', p_landmark: 'Ijebu Ode LGA, By the market' }),
    );
  });

  it('goes back with Back and keeps what was entered', async () => {
    const { el, click, type, heading, go } = await open();
    await click('.card-opt[role="radio"]');
    await click('.sev-urgent');
    await type('#sos-desc', 'Deep cut on the arm');
    go().click();
    await tick();
    expect(heading()).toContain('Step 2 of 3');

    (el.querySelector('.prog-back') as HTMLButtonElement).click();
    await tick();
    expect(heading()).toContain('Step 1 of 3');
    expect((el.querySelector('#sos-desc') as HTMLTextAreaElement).value).toBe('Deep cut on the arm');
    expect(el.querySelector('.sev-urgent')?.getAttribute('aria-checked')).toBe('true');
  });
});
