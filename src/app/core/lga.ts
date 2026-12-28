import { LocationCity } from './services/location.service';

/**
 * Local government areas each supported city's hospitals can be in.
 * Lagos: the 20 LGAs of Lagos State. Abuja: the 6 FCT area councils.
 * Port Harcourt: the LGAs that make up greater Port Harcourt. Ogun: the 20 LGAs of Ogun State.
 *
 * The database checks the same list (lga_ok in
 * supabase/migrations/20261227000200_ogun_state.sql): change both together.
 */
export const LGAS: Readonly<Record<LocationCity, readonly string[]>> = {
  Lagos: [
    'Agege', 'Ajeromi-Ifelodun', 'Alimosho', 'Amuwo-Odofin', 'Apapa', 'Badagry', 'Epe', 'Eti-Osa', 'Ibeju-Lekki',
    'Ifako-Ijaiye', 'Ikeja', 'Ikorodu', 'Kosofe', 'Lagos Island', 'Lagos Mainland', 'Mushin', 'Ojo', 'Oshodi-Isolo',
    'Shomolu', 'Surulere',
  ],
  Abuja: ['Abaji', 'Abuja Municipal', 'Bwari', 'Gwagwalada', 'Kuje', 'Kwali'],
  'Port Harcourt': ['Eleme', 'Emohua', 'Etche', 'Ikwerre', 'Obio-Akpor', 'Ogu-Bolo', 'Okrika', 'Oyigbo', 'Port Harcourt'],
  Ogun: [
    'Abeokuta North', 'Abeokuta South', 'Ado-Odo/Ota', 'Ewekoro', 'Ifo', 'Ijebu East', 'Ijebu North', 'Ijebu North East',
    'Ijebu Ode', 'Ikenne', 'Imeko Afon', 'Ipokia', 'Obafemi Owode', 'Odeda', 'Odogbolu', 'Ogun Waterside', 'Remo North',
    'Sagamu', 'Yewa North', 'Yewa South',
  ],
};

/** The LGAs for a city name (any case), or none for a city we don't list. */
export function lgasFor(city: string | null | undefined): readonly string[] {
  const key = (Object.keys(LGAS) as LocationCity[]).find((c) => c.toLowerCase() === (city ?? '').trim().toLowerCase());
  return key ? LGAS[key] : [];
}

/** The city a local government area belongs to (their names never repeat between cities). */
export function cityOfLga(lga: string): LocationCity | null {
  return (Object.keys(LGAS) as LocationCity[]).find((c) => LGAS[c].includes(lga)) ?? null;
}

/** Options for an LGA picker: one city's areas, or every city's when we only have a GPS position. */
export function lgaGroups(city: LocationCity | null): { city: LocationCity; lgas: readonly string[] }[] {
  return (city ? [city] : (Object.keys(LGAS) as LocationCity[])).map((c) => ({ city: c, lgas: LGAS[c] }));
}
