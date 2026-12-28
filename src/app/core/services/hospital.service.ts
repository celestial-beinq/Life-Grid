import { Injectable, inject } from '@angular/core';
import { DbService } from './db.service';
import { Department, DoctorSchedule, Hospital, Profile } from '../models';
import { SupabaseService } from './supabase.service';
import { distanceKm, driveMinutes, minutesSince, relativeTime } from '../utils';
import { cleanInt } from './policy';

export interface NearbyHospital {
  hospital: Hospital;
  km: number;
  minutes: number;
}

export function fullName(p: Pick<Profile, 'first_name' | 'last_name' | 'title'> | null | undefined): string {
  if (!p) return 'Unknown';
  return [p.title, p.first_name, p.last_name].filter(Boolean).join(' ');
}

export function initials(p: Pick<Profile, 'first_name' | 'last_name'> | null | undefined): string {
  if (!p) return '?';
  return (p.first_name[0] ?? '') + (p.last_name[0] ?? '');
}

/** After this long without an update, a bed count may no longer be right. */
const BEDS_STALE_MIN = 12 * 60;

/** How old a hospital's bed count is, in words, and whether to warn about it. */
export function bedsAge(h: Pick<Hospital, 'beds_updated_at'>, now: number): { text: string; stale: boolean } {
  if (!h.beds_updated_at) return { text: 'No update yet', stale: true };
  return { text: relativeTime(h.beds_updated_at, now), stale: minutesSince(h.beds_updated_at, now) > BEDS_STALE_MIN };
}

/** Whether a hospital can take an emergency right now. */
export function takesEmergencies(h: Hospital): boolean {
  return h.is_intake_active && h.beds_available > 0;
}

/**
 * Only the hospitals in the chosen local government. If none of them can take
 * an emergency (or no area is chosen), the whole list, so nobody is left
 * without a hospital to send to.
 */
export function onlyLga(list: NearbyHospital[], lga: string): NearbyHospital[] {
  const own = list.filter((n) => n.hospital.lga === lga);
  return lga && own.some((n) => takesEmergencies(n.hospital)) ? own : list;
}

/** Facility, department and staff directory (Hospital & Department Manager, 1.6.1). */
@Injectable({ providedIn: 'root' })
export class HospitalService {
  private readonly db = inject(DbService);
  private readonly supa = inject(SupabaseService);

  readonly hospitals = this.db.hospitals;

  inCity(city: string): Hospital[] {
    const target = city.trim().toLowerCase();
    return this.db.hospitals().filter((h) => h.city.trim().toLowerCase() === target);
  }

  hospital(id: string | undefined): Hospital | undefined {
    return this.db.hospitals().find((h) => h.id === id);
  }

  department(id: string | undefined): Department | undefined {
    return this.db.departments().find((d) => d.id === id);
  }

  departmentsOf(hospitalId: string): Department[] {
    return this.db.departments().filter((d) => d.hospital_id === hospitalId);
  }

  profile(id: string | undefined): Profile | undefined {
    return this.db.profiles().find((p) => p.id === id);
  }

  doctorsIn(departmentId: string): Profile[] {
    return this.db.profiles().filter((p) => p.role === 'doctor' && p.department_id === departmentId);
  }

  doctorsAt(hospitalId: string): Profile[] {
    return this.db.profiles().filter((p) => p.role === 'doctor' && p.hospital_id === hospitalId);
  }

  workingDays(doctorId: string): number[] {
    return this.db
      .schedules()
      .filter((s) => s.doctor_id === doctorId)
      .map((s) => s.day_of_week);
  }

  /** Nearest facilities first. Used by emergency routing and referrals. */
  nearby(lat: number, lng: number, opts: { activeOnly?: boolean; exclude?: string[] } = {}): NearbyHospital[] {
    return this.db
      .hospitals()
      .filter((h) => !opts.activeOnly || h.is_intake_active)
      .filter((h) => !opts.exclude?.includes(h.id))
      .map((hospital) => {
        const km = distanceKm(lat, lng, hospital.latitude, hospital.longitude);
        return { hospital, km, minutes: driveMinutes(km) };
      })
      .sort((a, b) => a.km - b.km);
  }

  /**
   * Hospitals for an emergency, by local government: the person's own LGA
   * first, then the rest of their city or state, then everywhere else.
   * Nearest first within each group.
   */
  byLga(lat: number, lng: number, opts: { lga?: string; city?: string | null; activeOnly?: boolean } = {}): NearbyHospital[] {
    const city = opts.city?.toLowerCase();
    const rank = (h: Hospital) => (opts.lga && h.lga === opts.lga ? 0 : city && h.city.trim().toLowerCase() === city ? 1 : 2);
    return this.nearby(lat, lng, { activeOnly: opts.activeOnly }).sort((a, b) => rank(a.hospital) - rank(b.hospital) || a.km - b.km);
  }

  async setIntake(hospitalId: string, active: boolean): Promise<void> {
    await this.supa.rpc('set_intake', { p_hospital: hospitalId, p_active: active });
    return this.db.refresh();
  }

  async updateCapacity(hospitalId: string, patch: Partial<Pick<Hospital, 'beds_available' | 'icu_available' | 'beds_total' | 'emergency_phone'>>): Promise<void> {
    const n = (v: unknown) => (v === undefined ? null : cleanInt(v, 0, 5000));
    await this.supa.rpc('update_capacity', {
      p_hospital: hospitalId, p_beds_total: n(patch.beds_total), p_beds_available: n(patch.beds_available),
      p_icu_available: n(patch.icu_available), p_emergency_phone: patch.emergency_phone?.trim() ?? null,
    });
    return this.db.refresh();
  }

  /** One bed freed (1), one bed taken (-1), or the count confirmed as still right (0). */
  async adjustBeds(hospitalId: string, change: -1 | 0 | 1): Promise<void> {
    await this.supa.rpc('adjust_beds', { p_hospital: hospitalId, p_change: change });
    return this.db.refresh();
  }

  async addHospital(h: Omit<Hospital, 'id' | 'created_at'>): Promise<void> {
    await this.supa.rpc('add_hospital', {
      p_name: h.name, p_address: h.address, p_city: h.city, p_latitude: h.latitude, p_longitude: h.longitude,
      p_emergency_phone: h.emergency_phone, p_beds_total: cleanInt(h.beds_total, 0, 5000),
      p_beds_available: cleanInt(h.beds_available, 0, 5000), p_icu_available: cleanInt(h.icu_available, 0, 5000),
      p_is_intake_active: h.is_intake_active, p_lga: h.lga ?? null,
    });
    return this.db.refresh();
  }

  /** Admin: correct any detail of a listed hospital. */
  async updateHospital(
    id: string,
    h: Pick<Hospital, 'name' | 'address' | 'city' | 'lga' | 'latitude' | 'longitude' | 'emergency_phone' | 'beds_total' | 'beds_available' | 'icu_available'>,
  ): Promise<void> {
    await this.supa.rpc('admin_update_hospital', {
      p_hospital: id, p_name: h.name, p_address: h.address, p_city: h.city, p_lga: h.lga ?? null,
      p_latitude: h.latitude, p_longitude: h.longitude, p_emergency_phone: h.emergency_phone,
      p_beds_total: cleanInt(h.beds_total, 0, 5000), p_beds_available: cleanInt(h.beds_available, 0, 5000),
      p_icu_available: cleanInt(h.icu_available, 0, 5000),
    });
    return this.db.refresh();
  }

  /** Admin: delete a hospital that has no staff accounts or patient records. */
  async deleteHospital(id: string): Promise<void> {
    await this.supa.rpc('admin_delete_hospital', { p_hospital: id });
    return this.db.refresh();
  }

  /** Admin: set or correct a listed hospital's local government area. */
  async setHospitalLga(hospitalId: string, lga: string): Promise<void> {
    await this.supa.rpc('set_hospital_lga', { p_hospital: hospitalId, p_lga: lga });
    return this.db.refresh();
  }

  async addDepartment(dept: Pick<Department, 'hospital_id' | 'name' | 'code'>): Promise<void> {
    await this.supa.rpc('add_department', { p_hospital: dept.hospital_id, p_name: dept.name, p_code: dept.code });
    return this.db.refresh();
  }

  /** The signed-in doctor replaces their weekly hours. `rows` holds the working days only. */
  async saveSchedule(rows: Omit<DoctorSchedule, 'id' | 'doctor_id'>[]): Promise<void> {
    await this.supa.rpc('save_schedule', { p_rows: rows });
    return this.db.refresh();
  }
}
