import { Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

/** Where Life-Grid lists hospitals: three cities and, for Ogun, the whole state. */
export type LocationCity = 'Lagos' | 'Abuja' | 'Port Harcourt' | 'Ogun';

export interface LocationOption {
  city: LocationCity;
  state: string;
  addressLabel: string;
  lat: number;
  lng: number;
  landmark: string;
}

export const SUPPORTED_LOCATIONS: readonly LocationOption[] = [
  { city: 'Lagos', state: 'Lagos State', addressLabel: 'Lagos, Lagos State', lat: 6.5244, lng: 3.3792, landmark: 'central Lagos' },
  { city: 'Abuja', state: 'FCT, Abuja', addressLabel: 'Abuja, FCT', lat: 9.0765, lng: 7.3986, landmark: 'central Abuja' },
  { city: 'Port Harcourt', state: 'Rivers State', addressLabel: 'Port Harcourt, Rivers State', lat: 4.8156, lng: 7.0498, landmark: 'central Port Harcourt' },
  { city: 'Ogun', state: 'Ogun State', addressLabel: 'Ogun State', lat: 7.1475, lng: 3.3619, landmark: 'central Abeokuta' },
];

export const DEFAULT_LOCATION: LocationCity = 'Lagos';
const STORAGE_KEY = 'lifegrid.location';

/** Normalize user or storage strings to a supported city, returning null if unrecognized. */
export function normalizeLocationCity(value: string | null | undefined): LocationCity | null {
  if (!value) return null;
  const key = value.trim().toLowerCase().replace(/\s+/g, '');
  if (key === 'lagos') return 'Lagos';
  if (key === 'abuja' || key === 'fct') return 'Abuja';
  if (key === 'portharcourt' || key === 'portharcout' || key === 'ph') return 'Port Harcourt';
  if (key === 'ogun' || key === 'ogunstate' || key === 'abeokuta') return 'Ogun';
  return null;
}

/** Holds the active city filter (Lagos by default; switchable across supported cities). */
@Injectable({ providedIn: 'root' })
export class LocationService {
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly active = signal<LocationCity>(this.load());

  readonly options = SUPPORTED_LOCATIONS;
  readonly city = this.active.asReadonly();
  readonly meta = computed<LocationOption>(
    () => SUPPORTED_LOCATIONS.find((o) => o.city === this.active()) ?? SUPPORTED_LOCATIONS[0],
  );

  constructor() {
    if (!this.browser) return;
    window.addEventListener('storage', (e) => {
      if (e.key !== STORAGE_KEY) return;
      this.active.set(normalizeLocationCity(e.newValue) ?? DEFAULT_LOCATION);
    });
  }

  setCity(value: string): void {
    const next = normalizeLocationCity(value);
    if (!next || next === this.active()) return;
    this.active.set(next);
    if (!this.browser) return;
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* ignore storage errors */
    }
  }

  private load(): LocationCity {
    if (!this.browser) return DEFAULT_LOCATION;
    try {
      return normalizeLocationCity(localStorage.getItem(STORAGE_KEY)) ?? DEFAULT_LOCATION;
    } catch {
      return DEFAULT_LOCATION;
    }
  }
}
