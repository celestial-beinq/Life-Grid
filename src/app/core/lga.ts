import { LocationCity } from './services/location.service';

/**
 * Local government areas each supported city's hospitals can be in.
 * Lagos: the 20 LGAs of Lagos State. Abuja: the 6 FCT area councils.
 * Port Harcourt: the LGAs that make up greater Port Harcourt.
 *
 * The database checks the same list (lga_ok in
 * supabase/migrations/20261227000100_hospital_lga.sql): change both together.
 */
export const LGAS: Readonly<Record<LocationCity, readonly string[]>> = {
  Lagos: [
    'Agege', 'Ajeromi-Ifelodun', 'Alimosho', 'Amuwo-Odofin', 'Apapa', 'Badagry', 'Epe', 'Eti-Osa', 'Ibeju-Lekki',
    'Ifako-Ijaiye', 'Ikeja', 'Ikorodu', 'Kosofe', 'Lagos Island', 'Lagos Mainland', 'Mushin', 'Ojo', 'Oshodi-Isolo',
    'Shomolu', 'Surulere',
  ],
  Abuja: ['Abaji', 'Abuja Municipal', 'Bwari', 'Gwagwalada', 'Kuje', 'Kwali'],
  'Port Harcourt': ['Eleme', 'Emohua', 'Etche', 'Ikwerre', 'Obio-Akpor', 'Ogu-Bolo', 'Okrika', 'Oyigbo', 'Port Harcourt'],
};

/** The LGAs for a city name (any case), or none for a city we don't list. */
export function lgasFor(city: string | null | undefined): readonly string[] {
  const key = (Object.keys(LGAS) as LocationCity[]).find((c) => c.toLowerCase() === (city ?? '').trim().toLowerCase());
  return key ? LGAS[key] : [];
}
