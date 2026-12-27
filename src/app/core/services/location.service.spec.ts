import { TestBed } from '@angular/core/testing';
import { LocationService, normalizeLocationCity } from './location.service';

describe('LocationService', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('defaults to Lagos and exposes Lagos, Abuja, Port Harcourt and Ogun', () => {
    TestBed.configureTestingModule({});
    const loc = TestBed.inject(LocationService);
    expect(loc.city()).toBe('Lagos');
    expect(loc.options.map((o) => o.city)).toEqual(['Lagos', 'Abuja', 'Port Harcourt', 'Ogun']);
  });

  it('switches and persists the selected location', () => {
    TestBed.configureTestingModule({});
    const loc = TestBed.inject(LocationService);
    loc.setCity('Abuja');
    expect(loc.city()).toBe('Abuja');
    expect(loc.meta().addressLabel).toBe('Abuja, FCT');
    expect(localStorage.getItem('lifegrid.location')).toBe('Abuja');

    loc.setCity('Port Harcourt');
    expect(loc.city()).toBe('Port Harcourt');
    expect(loc.meta().addressLabel).toBe('Port Harcourt, Rivers State');
  });

  it('normalizes city names and ignores unsupported cities', () => {
    expect(normalizeLocationCity('lagos')).toBe('Lagos');
    expect(normalizeLocationCity('portharcout')).toBe('Port Harcourt');
    expect(normalizeLocationCity('Ogun State')).toBe('Ogun');
    expect(normalizeLocationCity('abeokuta')).toBe('Ogun');
    expect(normalizeLocationCity('Kano')).toBeNull();
  });
});
