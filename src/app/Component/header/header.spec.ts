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

  it('should render location options defaulting to Lagos and switch locations', () => {
    fixture.detectChanges();
    const select = fixture.nativeElement.querySelector('#site-loc') as HTMLSelectElement;
    expect(select).toBeTruthy();
    const options = Array.from(select.options).map((o) => o.value);
    expect(options).toEqual(['Lagos', 'Abuja', 'Port Harcourt']);
    expect(loc.city()).toBe('Lagos');

    select.value = 'Abuja';
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(loc.city()).toBe('Abuja');
  });
});
