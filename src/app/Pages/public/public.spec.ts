import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { DbService } from '../../core/services/db.service';
import { fixtures } from '../../../testing/fixtures';

import { PublicHospitalsPage } from './hospitals';
import { PublicDoctorsPage } from './doctors';

describe('Life-Grid public directory pages', () => {
  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [PublicHospitalsPage, PublicDoctorsPage],
      providers: [provideRouter([])],
    }).compileComponents();
    TestBed.inject(DbService).useSnapshot(fixtures());
  });

  it('renders Registered hospitals page for active city', () => {
    const fixture = TestBed.createComponent(PublicHospitalsPage);
    fixture.detectChanges();
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Registered hospitals in Lagos');
    expect(text).toContain('Lagos Island General Hospital');
  });

  it('renders Hospital doctors page for active city', () => {
    const fixture = TestBed.createComponent(PublicDoctorsPage);
    fixture.detectChanges();
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Hospital doctors in Lagos');
  });
});
