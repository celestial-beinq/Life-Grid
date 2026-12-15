import { DbState, Profile, UserRole } from '../models';

/**
 * Who-may-do-what checks, run inside each write.
 * With Supabase these become Row Level Security policies; keeping them in
 * one place makes that move a straight translation.
 */
export class NotAllowedError extends Error {
  constructor(message = 'You don’t have access to do that. Sign in with the right account and try again.') {
    super(message);
  }
}

export function actorIn(d: DbState, actorId: string, ...roles: UserRole[]): Profile {
  const actor = d.profiles.find((p) => p.id === actorId);
  if (!actor || (roles.length && !roles.includes(actor.role))) throw new NotAllowedError();
  return actor;
}

/** Hospital admin of this facility, or a system admin. */
export function facilityManager(d: DbState, actorId: string, hospitalId: string): Profile {
  const actor = actorIn(d, actorId, 'hospital_admin', 'system_admin');
  if (actor.role === 'hospital_admin' && actor.hospital_id !== hospitalId) throw new NotAllowedError();
  return actor;
}

/** The patient themselves, or front-desk staff of the facility. */
export function ownerOrDesk(d: DbState, actorId: string, patientId: string, hospitalId: string): Profile {
  const actor = actorIn(d, actorId);
  if (actor.id === patientId) return actor;
  return facilityManager(d, actorId, hospitalId);
}

export function cleanInt(n: unknown, min = 0, max = 100_000): number {
  const v = Math.round(Number(n));
  if (!Number.isFinite(v)) throw new Error('Enter a whole number.');
  return Math.min(max, Math.max(min, v));
}
