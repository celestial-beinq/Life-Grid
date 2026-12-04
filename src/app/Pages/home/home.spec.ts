import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { Home } from './home';

describe('Home', () => {
  let component: Home;
  let fixture: ComponentFixture<Home>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Home],
      providers: [provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(Home);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should render the updated footer columns, links, and copyright', () => {
    fixture.detectChanges();
    const footer = fixture.nativeElement.querySelector('footer.foot') as HTMLElement | null;
    expect(footer).toBeTruthy();
    const headings = Array.from(footer!.querySelectorAll('h3')).map((h) => h.textContent?.trim());
    expect(headings).toEqual(['Services', 'Patients', 'Hospitals', 'Contact']);
    expect(footer!.textContent).toContain('All rights reserved.');
    expect(footer!.querySelector('a[href="tel:112"]')).toBeTruthy();
    expect(footer!.querySelector('a[href="mailto:hello@lifegrid.ng"]')).toBeTruthy();
  });
});
