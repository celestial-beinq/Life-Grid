import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { Header } from './header';
import { LocationService } from '../../core/services/location.service';

describe('Header', () => {
  let component: Header;
  let fixture: ComponentFixture<Header>;
  let loc: LocationService;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [Header],
      providers: [provideRouter([])],
    }).compileComponents();

    loc = TestBed.inject(LocationService);
    fixture = TestBed.createComponent(Header);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should list cities in the picker, defaulting to Lagos, and switch city', async () => {
    fixture.detectChanges();
    const trigger = fixture.nativeElement.querySelector('#site-loc') as HTMLButtonElement;
    expect(trigger).toBeTruthy();
    expect(trigger.textContent).toContain('Lagos');
    expect(loc.city()).toBe('Lagos');

    trigger.click();
    fixture.detectChanges();
    const options = Array.from(fixture.nativeElement.querySelectorAll('[role="option"]')) as HTMLElement[];
    expect(options.map((o) => o.querySelector('.name')?.textContent?.trim())).toEqual(['Lagos', 'Abuja', 'Port Harcourt', 'Ogun']);
    expect(options[0].getAttribute('aria-selected')).toBe('true');

    options[1].click();
    fixture.detectChanges();
    expect(loc.city()).toBe('Abuja');
    expect(fixture.nativeElement.querySelector('[role="listbox"]')).toBeNull();
    expect(trigger.textContent).toContain('Abuja');
  });

  it('should move Log in out of the main bar and into the top strip', () => {
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.actions a[href="/login"]')).toBeNull();
    expect(el.querySelector('.strip a[href="/login"]')?.textContent).toContain('Log in');
  });
});
