import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { CarelyHubService } from '../../core/services/carely-hub.service';
import { CarelyHospitalsPage } from './hospitals';
import { CarelyDoctorsPage } from './doctors';
import { CarelyRecordsPage } from './records';
import { CarelyVaccinationsPage } from './vaccinations';
import { CarelyMedicationsPage } from './medications';
import { CarelyBlogPage } from './blog';
import { CarelyConsultPage } from './consult';

describe('Carely pages and CarelyHubService', () => {
  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [
        CarelyHospitalsPage,
        CarelyDoctorsPage,
        CarelyRecordsPage,
        CarelyVaccinationsPage,
        CarelyMedicationsPage,
        CarelyBlogPage,
        CarelyConsultPage,
      ],
      providers: [provideRouter([])],
    }).compileComponents();
  });

  it('tracks vaccination milestones and medication doses in CarelyHubService', () => {
    const hub = TestBed.inject(CarelyHubService);
    const initialDone = hub.vaccineStats().done;
    const pending = hub.vaccines().find((v) => !v.completed)!;
    hub.toggleVaccine(pending.id);
    expect(hub.vaccineStats().done).toBe(initialDone + 1);

    const initialMedCount = hub.medications().length;
    hub.addMedication({
      name: 'Vitamin C',
      dosage: '500mg Tablet',
      category: 'Supplement',
      time: '9:00 AM',
      frequency: 'Daily',
    });
    expect(hub.medications().length).toBe(initialMedCount + 1);
  });

  it('renders Hospitals page', () => {
    const fixture = TestBed.createComponent(CarelyHospitalsPage);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Find a Hospital');
  });

  it('renders Doctors page', () => {
    const fixture = TestBed.createComponent(CarelyDoctorsPage);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('See Our Range of Doctors');
  });

  it('renders Records page', () => {
    const fixture = TestBed.createComponent(CarelyRecordsPage);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Access your medical records');
  });

  it('renders Vaccinations page', () => {
    const fixture = TestBed.createComponent(CarelyVaccinationsPage);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Vaccination Tracker');
  });

  it('renders Medications page', () => {
    const fixture = TestBed.createComponent(CarelyMedicationsPage);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Medication Tracker');
  });

  it('renders Blog page', () => {
    const fixture = TestBed.createComponent(CarelyBlogPage);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Better Health Starts With Better Knowledge');
  });

  it('renders Consult page', () => {
    const fixture = TestBed.createComponent(CarelyConsultPage);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Get Medical Advice Without Leaving Home');
  });
});
