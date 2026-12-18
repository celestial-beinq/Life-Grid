import { Injectable, inject } from '@angular/core';
import { DbService } from './db.service';
import { HospitalService, NearbyHospital } from './hospital.service';
import { DbState, EmergencyRequest, Profile, Severity, TRIAGE_CATEGORIES } from '../models';
import { NotAllowedError, actorIn, facilityManager } from './policy';

const SEVERITIES: Severity[] = ['critical', 'urgent', 'standard'];
import { pad, todayISO, uid } from '../utils';
import { phoneKey } from './auth.service';
import { pushNotification } from './notify';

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

/** The same phone already has an alert waiting; the UI opens that one instead. */
export class DuplicateSosError extends Error {
  constructor(readonly requestId: string, readonly reference: string) {
    super(`An alert from this number is already waiting for a reply (${reference}). Opening it now.`);
  }
}

const PHONE_RE = /^\+?[0-9\s-]{10,16}$/;

/** Emergency + Referral Managers (1.6.1, UC-08). */
@Injectable({ providedIn: 'root' })
export class EmergencyService {
  private readonly db = inject(DbService);
  private readonly hospitals = inject(HospitalService);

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

  submit(input: EmergencyInput): EmergencyRequest {
    let created: EmergencyRequest | undefined;
    const symptoms = this.validate(input);
    this.db.mutate((d) => {
      created = this.createIn(d, { ...input, symptoms });
    });
    return created!;
  }

  /**
   * Public SOS (no account). Finds or creates a guest record for the caller's
   * phone, then raises the request exactly like a signed-in patient would, so
   * the triage desk, queue and audit trail need nothing special. All in one
   * mutation: if anything fails, no guest record is left behind.
   */
  submitSos(input: SosInput): EmergencyRequest {
    const phone = (input.phone ?? '').trim();
    if (!PHONE_RE.test(phone) || phoneKey(phone).length < 10) {
      throw new Error('Enter a phone number the hospital can call back, like 0803 123 4567.');
    }
    const name = (input.name ?? '').trim().replace(/\s+/g, ' ').slice(0, 60);
    const landmark = (input.landmark ?? '').trim().replace(/\s+/g, ' ').slice(0, 160);
    const key = phoneKey(phone);
    const existing = this.db.profiles().find((p) => p.is_guest && phoneKey(p.phone_number) === key);
    if (existing && !input.referred_from_id) {
      const open = this.db.emergencies().find((e) => e.patient_id === existing.id && e.status === 'pending');
      if (open) throw new DuplicateSosError(open.id, open.reference);
    }
    const symptoms = this.validate({ ...input, patient_id: '' });
    let created: EmergencyRequest | undefined;
    this.db.mutate((d) => {
      let guest = d.profiles.find((p) => p.is_guest && phoneKey(p.phone_number) === key);
      const [first, ...rest] = name.split(' ');
      if (!guest) {
        guest = {
          id: uid(), first_name: first || 'Emergency', last_name: rest.join(' ') || 'caller', email: '', phone_number: phone,
          role: 'patient', is_guest: true, created_at: new Date().toISOString(),
        } satisfies Profile;
        d.profiles.push(guest);
      } else if (name) {
        guest.first_name = first;
        guest.last_name = rest.join(' ') || 'caller';
      }
      created = this.createIn(d, {
        patient_id: guest.id, hospital_id: input.hospital_id, triage_category: input.triage_category, severity: input.severity,
        symptoms, patient_lat: input.patient_lat, patient_lng: input.patient_lng, referred_from_id: input.referred_from_id,
      }, { on_behalf: !!input.on_behalf, landmark, phone, name: name || 'A caller' });
    });
    return created!;
  }

  /** Cancel a pending SOS alert. Only guest (SOS) requests can be cancelled this way. */
  cancelSos(id: string): void {
    const e = this.get(id);
    const owner = e ? this.db.profiles().find((p) => p.id === e.patient_id) : undefined;
    if (!e || !e.via_sos || !owner?.is_guest) throw new NotAllowedError();
    this.cancel(id, owner.id);
  }

  private validate(input: EmergencyInput): string {
    const symptoms = (input.symptoms ?? '').trim().slice(0, 1000);
    if (!TRIAGE_CATEGORIES.some((c) => c.id === input.triage_category)) throw new Error('Choose what kind of emergency this is.');
    if (!SEVERITIES.includes(input.severity)) throw new Error('Choose how serious it is.');
    if (symptoms.length < 10) throw new Error('Describe what’s happening in a few words so the team can prepare.');
    const { patient_lat: lat, patient_lng: lng } = input;
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      throw new Error('We couldn’t read your location. Turn on location or pick your area, then try again.');
    }
    return symptoms;
  }

  private createIn(d: DbState, input: EmergencyInput, sos?: { on_behalf: boolean; landmark: string; phone: string; name: string }): EmergencyRequest {
    let created: EmergencyRequest;
    actorIn(d, input.patient_id, 'patient');
    const h = d.hospitals.find((x) => x.id === input.hospital_id);
    if (!h) throw new Error('This hospital is no longer listed. Pick another one.');
    if (!h.is_intake_active || h.beds_available <= 0) {
      throw new Error(`${h.name} isn’t taking emergencies right now. Pick another hospital with free beds.`);
    }
    if (d.emergencies.some((e) => e.patient_id === input.patient_id && e.status === 'pending')) {
      throw new Error('You already have a request waiting for a reply. Open it to follow its progress, or cancel it first.');
    }
    if (input.referred_from_id) {
      const parent = d.emergencies.find((e) => e.id === input.referred_from_id);
      if (!parent || parent.patient_id !== input.patient_id || parent.status !== 'declined') throw new NotAllowedError();
      if (d.emergencies.some((e) => e.referred_from_id === parent.id)) {
        throw new Error('This request has already been sent to another hospital.');
      }
      for (let cur: typeof parent | undefined = parent; cur; cur = d.emergencies.find((e) => e.id === cur!.referred_from_id)) {
        if (cur.hospital_id === input.hospital_id) {
          throw new Error(`${h.name} has already declined this case. Pick another hospital.`);
        }
      }
    }
    const liveToken = d.queues.some(
      (q) => q.patient_id === input.patient_id && q.queue_type === 'emergency' && ['waiting', 'called', 'in_consultation'].includes(q.status),
    );
    if (liveToken) throw new Error('You already have an emergency token in a queue. Show it at the hospital entrance.');
    const refs = new Set(d.emergencies.map((e) => e.reference));
    let reference: string;
    do reference = `ER-${20000 + Math.floor(Math.random() * 9999)}`;
    while (refs.has(reference));
    created = { ...input, id: uid(), reference, status: 'pending', created_at: new Date().toISOString() };
    if (sos) {
      created.via_sos = true;
      created.on_behalf = sos.on_behalf;
      if (sos.landmark) created.caller_landmark = sos.landmark;
    }
    d.emergencies.push(created);
    const kind = TRIAGE_CATEGORIES.find((c) => c.id === input.triage_category)?.label ?? input.triage_category;
    for (const staff of d.profiles.filter((p) => p.role === 'hospital_admin' && p.hospital_id === input.hospital_id)) {
      if (sos) {
        pushNotification(d, staff.id, `SOS alert ${reference}`, `${kind}, ${input.severity}. ${sos.name} on ${sos.phone} is waiting for a call back. Open the triage desk.`, ['in_app', 'sms']);
      } else {
        pushNotification(d, staff.id, `Incoming emergency ${reference}`, `${kind}, ${input.severity}. Review it on the triage desk.`, ['in_app', 'sms']);
      }
    }
    this.db.log(input.patient_id, {
      action: sos ? (input.referred_from_id ? 'Re-routed SOS alert' : 'Raised SOS alert (no account)') : input.referred_from_id ? 'Re-routed emergency' : 'Sent emergency request',
      entity: 'emergency', entity_id: created.id, detail: reference,
    }, d);
    return created;
  }

  accept(id: string, actorId: string): void {
    this.db.mutate((d) => {
      const e = d.emergencies.find((x) => x.id === id);
      if (!e) throw new Error('This request no longer exists.');
      facilityManager(d, actorId, e.hospital_id);
      if (e.status !== 'pending') throw new Error('This request has already been handled.');
      const hosp = d.hospitals.find((x) => x.id === e.hospital_id);
      if (!hosp || hosp.beds_available <= 0) {
        throw new Error('No free beds are recorded. Update capacity in Settings first, or decline with a reason.');
      }
      const today = todayISO();
      const n =
        Math.max(0, ...d.queues.filter((q) => q.hospital_id === e.hospital_id && q.queue_date === today && q.queue_type === 'emergency').map((q) => q.token_number)) + 1;
      e.status = 'accepted';
      e.token_code = `EMG-${pad(n)}`;
      e.decided_at = new Date().toISOString();
      d.queues.push({
        id: uid(), hospital_id: e.hospital_id, emergency_id: e.id, patient_id: e.patient_id, token_code: e.token_code,
        queue_type: 'emergency', token_number: n, queue_date: today, status: 'waiting', call_count: 0,
        checked_in_at: new Date().toISOString(),
      });
      const h = d.hospitals.find((x) => x.id === e.hospital_id);
      if (h && h.beds_available > 0) h.beds_available -= 1;
      pushNotification(d, e.patient_id, `Accepted: ${e.token_code}`, `${h?.name} is expecting you. Show token ${e.token_code} at the emergency entrance.`, ['in_app', 'sms']);
      this.db.log(actorId, { action: 'Accepted emergency', entity: 'emergency', entity_id: e.id, detail: `${e.reference}, token ${e.token_code}` }, d);
    });
  }

  decline(id: string, reason: string, actorId: string): void {
    this.db.mutate((d) => {
      const e = d.emergencies.find((x) => x.id === id);
      if (!e) throw new Error('This request no longer exists.');
      facilityManager(d, actorId, e.hospital_id);
      if (e.status !== 'pending') throw new Error('This request has already been handled.');
      reason = (reason ?? '').trim().slice(0, 300);
      if (!reason) throw new Error('Give a reason so the patient knows where to go next.');
      e.status = 'declined';
      e.refusal_reason = reason;
      e.decided_at = new Date().toISOString();
      const h = d.hospitals.find((x) => x.id === e.hospital_id);
      pushNotification(d, e.patient_id, `${h?.name} can’t take this case`, `Reason: ${reason}. Open your request to see the nearest hospitals with space.`, ['in_app', 'sms']);
      this.db.log(actorId, { action: 'Declined emergency', entity: 'emergency', entity_id: e.id, detail: `${e.reference}: ${reason}` }, d);
    });
  }

  cancel(id: string, actorId: string): void {
    this.db.mutate((d) => {
      const e = d.emergencies.find((x) => x.id === id);
      if (!e) throw new Error('This request no longer exists.');
      if (e.patient_id !== actorId) throw new NotAllowedError();
      if (e.status !== 'pending') throw new Error('The hospital has already replied, so this can’t be cancelled here.');
      e.status = 'cancelled';
      e.decided_at = new Date().toISOString();
      this.db.log(actorId, { action: 'Cancelled emergency', entity: 'emergency', entity_id: e.id, detail: e.reference }, d);
    });
  }
}
