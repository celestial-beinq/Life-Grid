import { Injectable, inject } from '@angular/core';
import { DbService } from './db.service';
import { Department, DoctorSchedule, Hospital, Profile } from '../models';
import { SupabaseService } from './supabase.service';
import { distanceKm, driveMinutes, uid } from '../utils';
import { actorIn, cleanInt, facilityManager } from './policy';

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

  async setIntake(hospitalId: string, active: boolean, actorId: string): Promise<void> {
    if (this.db.remote) {
      await this.supa.rpc('set_intake', { p_hospital: hospitalId, p_active: active });
      return this.db.refresh();
    }
    this.db.mutate((d) => {
      const h = d.hospitals.find((x) => x.id === hospitalId);
      if (!h) throw new Error('This hospital is no longer listed.');
      facilityManager(d, actorId, h.id);
      h.is_intake_active = active;
      this.db.log(actorId, {
        action: active ? 'Resumed emergency intake' : 'Paused emergency intake',
        entity: 'hospital', entity_id: h.id, detail: h.name,
      }, d);
    });
  }

  async updateCapacity(hospitalId: string, patch: Partial<Pick<Hospital, 'beds_available' | 'icu_available' | 'beds_total' | 'emergency_phone'>>, actorId: string): Promise<void> {
    if (this.db.remote) {
      const n = (v: unknown) => (v === undefined ? null : cleanInt(v, 0, 5000));
      await this.supa.rpc('update_capacity', {
        p_hospital: hospitalId, p_beds_total: n(patch.beds_total), p_beds_available: n(patch.beds_available),
        p_icu_available: n(patch.icu_available), p_emergency_phone: patch.emergency_phone?.trim() ?? null,
      });
      return this.db.refresh();
    }
    this.db.mutate((d) => {
      const h = d.hospitals.find((x) => x.id === hospitalId);
      if (!h) throw new Error('This hospital is no longer listed.');
      facilityManager(d, actorId, h.id);
      if (patch.beds_total !== undefined) h.beds_total = cleanInt(patch.beds_total, 0, 5000);
      if (patch.beds_available !== undefined) h.beds_available = cleanInt(patch.beds_available, 0, 5000);
      if (patch.icu_available !== undefined) h.icu_available = cleanInt(patch.icu_available, 0, 5000);
      if (patch.emergency_phone !== undefined) {
        const phone = patch.emergency_phone.trim();
        if (!/^\+?[0-9\s-]{7,16}$/.test(phone)) throw new Error('Enter a valid emergency phone number.');
        h.emergency_phone = phone;
      }
      h.beds_available = Math.min(h.beds_available, h.beds_total);
      h.icu_available = Math.min(h.icu_available, h.beds_total);
      this.db.log(actorId, {
        action: 'Updated capacity', entity: 'hospital', entity_id: h.id,
        detail: `${h.beds_available} beds, ${h.icu_available} ICU`,
      }, d);
    });
  }

  async addHospital(h: Hospital, actorId: string): Promise<void> {
    if (this.db.remote) {
      await this.supa.rpc('add_hospital', {
        p_name: h.name, p_address: h.address, p_city: h.city, p_latitude: h.latitude, p_longitude: h.longitude,
        p_emergency_phone: h.emergency_phone, p_beds_total: cleanInt(h.beds_total, 0, 5000),
        p_beds_available: cleanInt(h.beds_available, 0, 5000), p_icu_available: cleanInt(h.icu_available, 0, 5000),
        p_is_intake_active: h.is_intake_active,
      });
      return this.db.refresh();
    }
    this.db.mutate((d) => {
      actorIn(d, actorId, 'system_admin');
      if (!h.name.trim() || !h.address.trim() || !h.city.trim()) throw new Error('Enter the hospital name, address and city.');
      if (h.name.trim().length > 120 || h.address.trim().length > 200 || h.city.trim().length > 60) {
        throw new Error('Shorten the hospital name (120), address (200) or city (60 characters).');
      }
      if (!/^\+?[0-9\s-]{7,16}$/.test((h.emergency_phone ?? '').trim())) throw new Error('Enter a valid emergency phone number.');
      if (d.hospitals.some((x) => x.name.trim().toLowerCase() === h.name.trim().toLowerCase())) {
        throw new Error('A hospital with this name is already registered.');
      }
      if (!Number.isFinite(h.latitude) || !Number.isFinite(h.longitude) || Math.abs(h.latitude) > 90 || Math.abs(h.longitude) > 180) {
        throw new Error('Enter a valid map location (latitude and longitude).');
      }
      h = { ...h, name: h.name.trim(), address: h.address.trim(), city: h.city.trim(), emergency_phone: h.emergency_phone.trim(), beds_total: cleanInt(h.beds_total, 0, 5000) };
      h.beds_available = Math.min(cleanInt(h.beds_available, 0, 5000), h.beds_total);
      h.icu_available = Math.min(cleanInt(h.icu_available, 0, 5000), h.beds_total);
      d.hospitals.push(h);
      this.db.log(actorId, { action: 'Registered hospital', entity: 'hospital', entity_id: h.id, detail: h.name }, d);
    });
  }

  async addDepartment(dept: Department, actorId: string): Promise<void> {
    if (this.db.remote) {
      await this.supa.rpc('add_department', { p_hospital: dept.hospital_id, p_name: dept.name, p_code: dept.code });
      return this.db.refresh();
    }
    this.db.mutate((d) => {
      facilityManager(d, actorId, dept.hospital_id);
      const name = dept.name.trim();
      const code = dept.code.trim().toUpperCase();
      if (!name || !code) throw new Error('Enter a department name and short code.');
      if (name.length > 80) throw new Error('Keep the department name under 80 characters.');
      if (!/^[A-Z0-9]{1,5}$/.test(code)) throw new Error('Use 1 to 5 letters or numbers for the short code, like OPH.');
      const clash = d.departments.some(
        (x) => x.hospital_id === dept.hospital_id && (x.name.toLowerCase() === name.toLowerCase() || x.code === code),
      );
      if (clash) throw new Error('This hospital already has a department with that name or code.');
      dept = { ...dept, name, code };
      d.departments.push(dept);
      this.db.log(actorId, { action: 'Added department', entity: 'hospital', entity_id: dept.hospital_id, detail: dept.name }, d);
    });
  }

  /** A doctor replaces their weekly hours. `rows` holds the working days only. */
  async saveSchedule(doctorId: string, rows: Omit<DoctorSchedule, 'id' | 'doctor_id'>[], weeklySlots: number): Promise<void> {
    if (this.db.remote) {
      await this.supa.rpc('save_schedule', { p_rows: rows });
      return this.db.refresh();
    }
    this.db.mutate((d) => {
      actorIn(d, doctorId, 'doctor');
      d.schedules = d.schedules.filter((s) => s.doctor_id !== doctorId);
      for (const r of rows) d.schedules.push({ ...r, id: uid(), doctor_id: doctorId });
      this.db.log(doctorId, { action: 'Updated hospital hours', entity: 'profile', entity_id: doctorId, detail: `${weeklySlots} slots a week` }, d);
    });
  }
}
