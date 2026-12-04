import { Injectable, inject } from '@angular/core';
import { DbService } from './db.service';
import { Department, Hospital, Profile } from '../models';
import { distanceKm, driveMinutes } from '../utils';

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

  setIntake(hospitalId: string, active: boolean, actorId: string): void {
    this.db.mutate((d) => {
      const h = d.hospitals.find((x) => x.id === hospitalId);
      if (!h) return;
      h.is_intake_active = active;
      this.db.log(actorId, {
        action: active ? 'Resumed emergency intake' : 'Paused emergency intake',
        entity: 'hospital', entity_id: h.id, detail: h.name,
      }, d);
    });
  }

  updateCapacity(hospitalId: string, patch: Partial<Pick<Hospital, 'beds_available' | 'icu_available' | 'beds_total' | 'emergency_phone'>>, actorId: string): void {
    this.db.mutate((d) => {
      const h = d.hospitals.find((x) => x.id === hospitalId);
      if (!h) return;
      Object.assign(h, patch);
      h.beds_available = Math.min(Math.max(0, h.beds_available), h.beds_total);
      h.icu_available = Math.max(0, h.icu_available);
      this.db.log(actorId, {
        action: 'Updated capacity', entity: 'hospital', entity_id: h.id,
        detail: `${h.beds_available} beds, ${h.icu_available} ICU`,
      }, d);
    });
  }

  addHospital(h: Hospital, actorId: string): void {
    this.db.mutate((d) => {
      d.hospitals.push(h);
      this.db.log(actorId, { action: 'Registered hospital', entity: 'hospital', entity_id: h.id, detail: h.name }, d);
    });
  }

  addDepartment(dept: Department, actorId: string): void {
    this.db.mutate((d) => {
      d.departments.push(dept);
      this.db.log(actorId, { action: 'Added department', entity: 'hospital', entity_id: dept.hospital_id, detail: dept.name }, d);
    });
  }
}
