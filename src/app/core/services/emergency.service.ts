import { Injectable, PLATFORM_ID, inject } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { DbService, fromDb } from './db.service';
import { SupabaseService } from './supabase.service';
import { DuplicateSosError } from '../errors';
import { HospitalService, NearbyHospital } from './hospital.service';
import { EmergencyRequest, Profile, QueueEntry, Severity, TRIAGE_CATEGORIES } from '../models';
import { phoneKey } from './auth.service';

const SEVERITIES: Severity[] = ['critical', 'urgent', 'standard'];

export interface EmergencyInput {
  patient_id: string;
  hospital_id: string;
  triage_category: string;
  severity: Severity;
  symptoms: string;
  patient_lat: number;
  patient_lng: number;
  referred_from_id?: string;
}

/** What the public SOS form sends: no account, just a callback number. */
export interface SosInput {
  name: string;
  phone: string;
  on_behalf: boolean;
  landmark: string;
  hospital_id: string;
  triage_category: string;
  severity: Severity;
  symptoms: string;
  patient_lat: number;
  patient_lng: number;
  referred_from_id?: string;
}

export { DuplicateSosError };

/** Private SOS keys for alerts raised on this device. */
const SOS_KEYS = 'lifegrid.sos-keys';

interface SosStatus {
  owner: boolean;
  request: unknown;
  chain: unknown[];
  queue: unknown[];
  caller: unknown;
}

const PHONE_RE = /^\+?[0-9\s-]{10,16}$/;

/** Emergency + Referral Managers (1.6.1, UC-08). */
@Injectable({ providedIn: 'root' })
export class EmergencyService {
  private readonly db = inject(DbService);
  private readonly supa = inject(SupabaseService);
  private readonly hospitals = inject(HospitalService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  // --- SOS private keys -----------------------------------------------------

  private keys(): Record<string, string> {
    if (!this.browser) return {};
    try {
      const raw = JSON.parse(localStorage.getItem(SOS_KEYS) ?? '{}') as Record<string, unknown>;
      return Object.fromEntries(Object.entries(raw).filter((e): e is [string, string] => typeof e[1] === 'string' && /^[0-9a-f]{32,128}$/.test(e[1])));
    } catch {
      return {};
    }
  }

  private saveKey(id: string, key: string): void {
    if (!this.browser) return;
    try {
      const all = { ...this.keys(), [id]: key };
      localStorage.setItem(SOS_KEYS, JSON.stringify(Object.fromEntries(Object.entries(all).slice(-20))));
    } catch {
      /* this device just won't be able to cancel */
    }
  }

  /**
   * True when this device raised the alert, so it may cancel or re-route it.
   * Anyone else with the link sees a read-only, masked view.
   */
  ownsSos(id: string): boolean {
    return !!this.keys()[id];
  }

  /**
   * Loads a public SOS alert by its link. Resolves false when no such alert exists.
   */
  async loadSos(id: string): Promise<boolean> {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return false;
    const s = await this.supa.rpc<SosStatus | null>('sos_status', { p_id: id, p_key: this.keys()[id] ?? null });
    if (!s) return false;
    const caller = fromDb<Profile>(s.caller);
    this.db.merge({
      emergencies: s.chain.map((r) => fromDb<EmergencyRequest>(r)),
      profiles: [caller],
      queues: s.queue.map((q) => ({ ...fromDb<QueueEntry>(q), patient_id: caller.id })),
    });
    return true;
  }

  get(id: string | undefined): EmergencyRequest | undefined {
    return this.db.emergencies().find((e) => e.id === id);
  }

  forPatient(patientId: string): EmergencyRequest[] {
    return this.db
      .emergencies()
      .filter((e) => e.patient_id === patientId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  forHospital(hospitalId: string): EmergencyRequest[] {
    return this.db
      .emergencies()
      .filter((e) => e.hospital_id === hospitalId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  /** Every facility that has already declined this patient in the chain. */
  declinedChain(req: EmergencyRequest): string[] {
    const ids: string[] = [];
    let cur: EmergencyRequest | undefined = req;
    while (cur) {
      if (cur.status === 'declined') ids.push(cur.hospital_id);
      cur = this.get(cur.referred_from_id);
    }
    return ids;
  }

  /** FR-10: nearest active facilities, skipping any that already declined. */
  referralsFor(req: EmergencyRequest, limit = 3): NearbyHospital[] {
    return this.hospitals
      .nearby(req.patient_lat, req.patient_lng, { activeOnly: true, exclude: this.declinedChain(req) })
      .filter((n) => n.hospital.beds_available > 0)
      .slice(0, limit);
  }

  /** Follow-up request created when the patient re-routes after a decline. */
  childOf(req: EmergencyRequest): EmergencyRequest | undefined {
    return this.db.emergencies().find((e) => e.referred_from_id === req.id);
  }

  async submit(input: EmergencyInput): Promise<EmergencyRequest> {
    const symptoms = this.validate(input);
    const row = await this.supa.rpc<unknown>('submit_emergency', {
      p_hospital: input.hospital_id, p_category: input.triage_category, p_severity: input.severity, p_symptoms: symptoms,
      p_lat: input.patient_lat, p_lng: input.patient_lng, p_referred_from: input.referred_from_id ?? null,
    });
    await this.db.refresh();
    return fromDb<EmergencyRequest>(row);
  }

  /**
   * Public SOS (no account). The server finds or creates a guest record for the
   * caller's phone and raises the request like a signed-in patient would. The
   * private key it returns stays on this device so it can cancel or re-route.
   */
  async submitSos(input: SosInput): Promise<EmergencyRequest> {
    const referral = input.referred_from_id ?? null;
    if (!referral) {
      const phone = (input.phone ?? '').trim();
      if (!PHONE_RE.test(phone) || phoneKey(phone).length < 10) {
        throw new Error('Enter a phone number the hospital can call back, like 0803 123 4567.');
      }
    }
    const symptoms = this.validate({ ...input, patient_id: '' });
    const res = await this.supa.rpc<{ request: unknown; key: string }>('submit_sos', {
      p_name: (input.name ?? '').trim().slice(0, 60), p_phone: (input.phone ?? '').trim(), p_on_behalf: !!input.on_behalf,
      p_landmark: (input.landmark ?? '').trim().slice(0, 160), p_hospital: input.hospital_id, p_category: input.triage_category,
      p_severity: input.severity, p_symptoms: symptoms, p_lat: input.patient_lat, p_lng: input.patient_lng,
      p_referred_from: referral, p_key: referral ? (this.keys()[referral] ?? null) : null,
    });
    const created = fromDb<EmergencyRequest>(res.request);
    this.saveKey(created.id, res.key);
    await this.loadSos(created.id).catch(() => this.db.merge({ emergencies: [created] }));
    return created;
  }

  /** Cancel a pending SOS alert. Only guest (SOS) requests can be cancelled this way. */
  async cancelSos(id: string): Promise<void> {
    await this.supa.rpc('cancel_sos', { p_id: id, p_key: this.keys()[id] ?? null });
    await this.loadSos(id);
  }

  private validate(input: EmergencyInput): string {
    const symptoms = (input.symptoms ?? '').trim().slice(0, 1000);
    if (!TRIAGE_CATEGORIES.some((c) => c.id === input.triage_category)) throw new Error('Choose what kind of emergency this is.');
    if (!SEVERITIES.includes(input.severity)) throw new Error('Choose how serious it is.');
    if (symptoms.length < 10) throw new Error('Describe the symptoms in a few words so the team can prepare.');
    const { patient_lat: lat, patient_lng: lng } = input;
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      throw new Error('We couldn’t read your location. Turn on location or pick your area, then try again.');
    }
    return symptoms;
  }

  async accept(id: string): Promise<void> {
    await this.supa.rpc('accept_emergency', { p_id: id });
    return this.db.refresh();
  }

  async decline(id: string, reason: string): Promise<void> {
    const why = (reason ?? '').trim().slice(0, 300);
    if (!why) throw new Error('Give a reason so the patient knows where to go next.');
    await this.supa.rpc('decline_emergency', { p_id: id, p_reason: why });
    return this.db.refresh();
  }

  async cancel(id: string): Promise<void> {
    await this.supa.rpc('cancel_emergency', { p_id: id });
    return this.db.refresh();
  }
}
