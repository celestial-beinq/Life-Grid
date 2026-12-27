import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { DbService } from '../../core/services/db.service';
import { fixtures } from '../../../testing/fixtures';

import { Home } from './home';
import { LocationService } from '../../core/services/location.service';

describe('Home', () => {
  let component: Home;
  let fixture: ComponentFixture<Home>;
  let loc: LocationService;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [Home],
      providers: [provideRouter([])],
    }).compileComponents();
    TestBed.inject(DbService).useSnapshot(fixtures());

    loc = TestBed.inject(LocationService);
    fixture = TestBed.createComponent(Home);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should default to Lagos and switch displayed hospitals and copy by location', () => {
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('#hosp-h')?.textContent).toContain('Where you can book in Lagos');
    expect(el.textContent).toContain('Lagos Island General Hospital');
    expect(el.textContent).not.toContain('Wuse Central Teaching Hospital');

    const tabs = Array.from(el.querySelectorAll('.loc-tabs button')) as HTMLButtonElement[];
    expect(tabs.map((b) => b.textContent?.trim())).toEqual(['Lagos', 'Abuja', 'Port Harcourt', 'Ogun']);

    tabs[1].click(); // Abuja
    fixture.detectChanges();
    expect(loc.city()).toBe('Abuja');
    expect(el.querySelector('#hosp-h')?.textContent).toContain('Where you can book in Abuja');
    expect(el.textContent).toContain('Wuse Central Teaching Hospital');
    expect(el.textContent).not.toContain('Lagos Island General Hospital');
    expect(el.querySelector('footer.foot')?.textContent).toContain('Abuja, FCT');

    tabs[2].click(); // Port Harcourt
    fixture.detectChanges();
    expect(loc.city()).toBe('Port Harcourt');
    expect(el.textContent).toContain('Rivers Crest Teaching Hospital');
    expect(el.querySelector('footer.foot')?.textContent).toContain('Port Harcourt, Rivers State');
  });

  it('should render the updated footer columns, links, and copyright', () => {
    fixture.detectChanges();
    const footer = fixture.nativeElement.querySelector('footer.foot') as HTMLElement | null;
    expect(footer).toBeTruthy();
    const headings = Array.from(footer!.querySelectorAll('h3')).map((h) => h.textContent?.trim());
    expect(headings).toEqual(['Find care', 'Patients', 'Hospitals', 'Contact']);
    expect(footer!.textContent).toContain('not a substitute for emergency services');
    expect(footer!.textContent).toContain('Lagos, Lagos State');
    expect(footer!.querySelector('a[href="tel:112"]')).toBeTruthy();
    expect(footer!.querySelector('a[href="mailto:hello@lifegrid.ng"]')).toBeTruthy();
  });
});
