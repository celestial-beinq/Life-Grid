import { Type, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AdminAnalyticsPage } from './analytics';
import { AdminAppointmentsPage } from './appointments';
import { AdminDepartmentsPage } from './departments';
import { AdminEmergenciesPage } from './emergencies';
import { AdminHospitalsPage } from './hospitals';
import { AdminQueuesPage } from './queues';
import { AdminSettingsPage } from './settings';
import { AuthService } from '../../core/services/auth.service';
import { DbService } from '../../core/services/db.service';
import { HospitalService } from '../../core/services/hospital.service';
import { Appointment, EmergencyRequest, Profile } from '../../core/models';
import { addDays, todayISO } from '../../core/utils';
import { fixtures, minutesAgo } from '../../../testing/fixtures';

const admin: Profile = {
  id: 'u-admin', first_name: 'Ada', last_name: 'Admin', email: 'admin@example.test', phone_number: '0803 222 2222',
  role: 'system_admin', created_at: '2026-01-01T08:00:00.000Z',
};

function emergency(id: string, status: EmergencyRequest['status'], min: number, extra: Partial<EmergencyRequest> = {}): EmergencyRequest {
  return {
    id, reference: `REF-${id}`, patient_id: 'p-segun', hospital_id: 'h-wuse', triage_category: 'cardiac', severity: 'critical',
    symptoms: 'Private symptoms text', patient_lat: 9, patient_lng: 7, status, created_at: minutesAgo(min), ...extra,
  };
}

function booking(id: string, date: string, hospital = 'h-wuse'): Appointment {
  return {
    id, patient_id: 'p-segun', hospital_id: hospital, department_id: 'd-wuse-gen', doctor_id: 'u-dr-musa', appointment_date: date,
    appointment_time: '09:00', status: 'confirmed', booking_reference: `BK-${id}`, reason: 'Private reason text', created_at: minutesAgo(500),
  };
}

function render<T>(page: Type<T>) {
  const fixture = TestBed.createComponent(page);
  fixture.detectChanges();
  return { fixture, el: fixture.nativeElement as HTMLElement, text: () => (fixture.nativeElement as HTMLElement).textContent ?? '' };
}

describe('admin sections', () => {
  const changePassword = vi.fn();

  beforeEach(() => {
    changePassword.mockReset().mockResolvedValue(undefined);
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: AuthService, useValue: { user: signal(admin), changePassword } }],
    });
    TestBed.inject(DbService).useSnapshot({
      ...fixtures(),
      emergencies: [
        emergency('new', 'accepted', 1, { decided_at: minutesAgo(0) }),
        emergency('late', 'pending', 25),
        emergency('no', 'declined', 60, { decided_at: minutesAgo(50) }),
      ],
      appointments: [booking('past', addDays(todayISO(), -3)), booking('soon', addDays(todayISO(), 2)), booking('today', todayISO())],
    });
  });

  it('lists undecided emergencies first, flags late ones and hides symptoms', () => {
    const { el, text } = render(AdminEmergenciesPage);
    const first = el.querySelector('tbody tr')!;
    expect(first.textContent).toContain('REF-late');
    expect(first.classList).toContain('emg-row');
    expect(first.querySelector('a')!.getAttribute('href')).toContain('tel:');
    expect(el.querySelectorAll('tbody a').length).toBe(1);
    const tile = (label: string) => [...el.querySelectorAll('.metric')].find((m) => m.querySelector('.metric-label')!.textContent === label)!.textContent;
    expect(tile('Accepted')).toContain('1 of 2 decided');
    expect(tile('Declined')).toContain('50%');
    expect(tile('Declined')).toContain('1 of 2 decided');
    expect(text()).not.toContain('Private symptoms');
  });

  it('shows appointments from today on, soonest first, without the reason', () => {
    const { fixture, el, text } = render(AdminAppointmentsPage);
    const refs = () => [...el.querySelectorAll('tbody .code')].map((x) => x.textContent);
    expect(refs()).toEqual(['BK-today', 'BK-soon']);
    expect(text()).not.toContain('Private reason');
    [...el.querySelectorAll<HTMLButtonElement>('.seg button')].find((b) => b.textContent === 'Past')!.click();
    fixture.detectChanges();
    expect(refs()).toEqual(['BK-past']);
  });

  it('puts the busiest hospital’s queue first', () => {
    const { el } = render(AdminQueuesPage);
    expect(el.querySelectorAll('tbody tr').length).toBe(3);
    const cells = [...el.querySelector('tbody tr')!.querySelectorAll('td')].map((c) => c.textContent!.trim());
    expect(cells[0]).toContain('Rivers Crest');
    expect(cells.slice(1, 5)).toEqual(['3', '1', '1', '1']);
  });

  it('lists every hospital’s departments and checks a new one before saving', () => {
    const { fixture, el, text } = render(AdminDepartmentsPage);
    expect(el.querySelectorAll('tbody tr').length).toBe(3);
    el.querySelector<HTMLButtonElement>('.page-actions button')!.click();
    fixture.detectChanges();
    el.querySelector('form')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    expect(text()).toContain('Choose the hospital this department is in.');
    expect(text()).toContain('Use 2 to 5 letters or numbers.');
  });

  it('pages the hospital table and keeps its controls visible on one page', () => {
    const db = TestBed.inject(DbService);
    const base = fixtures().hospitals![0];
    const list = (n: number) => Array.from({ length: n }, (_, i) => ({ ...base, id: `h-${i}`, name: `Hospital ${i}` }));
    db.useSnapshot({ hospitals: list(12) });
    const { fixture, el } = render(AdminHospitalsPage);
    const rows = () => el.querySelectorAll('tbody tr').length;
    const click = (sel: string) => {
      el.querySelector<HTMLButtonElement>(sel)!.click();
      fixture.detectChanges();
    };
    expect(rows()).toBe(10);
    click('[aria-label="Next page"]');
    expect(rows()).toBe(2);
    db.useSnapshot({ hospitals: list(9) });
    fixture.detectChanges();
    expect(rows()).toBe(9);
    expect(el.querySelectorAll('.num').length).toBe(1);
    click('[aria-label="Show 5 rows per page"]');
    expect(rows()).toBe(5);
    click('[aria-label="Page 2"]');
    expect(rows()).toBe(4);
  });

  it('deletes an empty hospital after confirming, but not one with records or staff', async () => {
    const remove = vi.spyOn(TestBed.inject(HospitalService), 'deleteHospital').mockResolvedValue(undefined);
    const db = TestBed.inject(DbService);
    const base = fixtures().hospitals![0];
    const at = (id: string) => ({ ...base, id, name: `Hospital ${id}` });
    db.useSnapshot({
      hospitals: [at('empty'), at('staffed'), at('records')],
      profiles: [{ ...admin, id: 'u-staff', role: 'hospital_admin', hospital_id: 'staffed' }],
      appointments: [booking('old', todayISO(), 'records')],
    });
    const { fixture, el, text } = render(AdminHospitalsPage);
    const ask = (id: string) => {
      el.querySelector<HTMLButtonElement>(`[aria-label="Delete Hospital ${id}"]`)!.click();
      fixture.detectChanges();
      return el.querySelector<HTMLButtonElement>('.lg-dialog-foot .btn-emergency')!;
    };
    expect(ask('records').disabled).toBe(true);
    expect(text()).toContain('It has patient records');
    expect(ask('staffed').disabled).toBe(true);
    expect(text()).toContain('It still has 1 staff account.');
    const go = ask('empty');
    expect(go.disabled).toBe(false);
    expect(remove).not.toHaveBeenCalled();
    go.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(remove).toHaveBeenCalledExactlyOnceWith('empty');
    expect(el.querySelector('.lg-dialog')).toBeNull();
  });

  it('adds hospitals together and compares them', () => {
    const { el } = render(AdminAnalyticsPage);
    expect(el.querySelector('.metric-value')!.textContent).toBe('7'); // regular tokens at all three
    expect(el.querySelectorAll('.table-frame tbody tr').length).toBe(3);
  });

  it('changes the password only with matching entries, passing the current one', async () => {
    const { fixture, el, text } = render(AdminSettingsPage);
    const type = (id: string, v: string) => {
      const i = el.querySelector<HTMLInputElement>(id)!;
      i.value = v;
      i.dispatchEvent(new Event('input'));
    };
    const submit = async () => {
      el.querySelectorAll('form')[1].dispatchEvent(new Event('submit'));
      await fixture.whenStable();
      fixture.detectChanges();
    };
    type('#st-cur', 'old-password');
    type('#st-new', 'brand-new-pass');
    type('#st-again', 'different-pass');
    await submit();
    expect(text()).toContain('The two passwords don’t match.');
    expect(changePassword).not.toHaveBeenCalled();
    type('#st-again', 'brand-new-pass');
    await submit();
    expect(changePassword).toHaveBeenCalledWith('brand-new-pass', 'old-password');
  });
});
