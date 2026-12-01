import { Injectable, inject } from '@angular/core';
import { DbService } from './db.service';
import { HospitalService, NearbyHospital } from './hospital.service';
import { EmergencyRequest, Severity } from '../models';
import { pad, todayISO, uid } from '../utils';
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
    this.db.mutate((d) => {
      const refs = new Set(d.emergencies.map((e) => e.reference));
      let reference: string;
      do reference = `ER-${20000 + Math.floor(Math.random() * 9999)}`;
      while (refs.has(reference));
      created = { ...input, id: uid(), reference, status: 'pending', created_at: new Date().toISOString() };
      d.emergencies.push(created);
      for (const staff of d.profiles.filter((p) => p.role === 'hospital_admin' && p.hospital_id === input.hospital_id)) {
        pushNotification(d, staff.id, `Incoming emergency ${reference}`, `${input.triage_category}, ${input.severity}. Review it on the triage desk.`, ['in_app', 'sms']);
      }
      this.db.log(input.patient_id, {
        action: input.referred_from_id ? 'Re-routed emergency' : 'Sent emergency request',
        entity: 'emergency', entity_id: created.id, detail: reference,
      }, d);
    });
    return created!;
  }

  accept(id: string, actorId: string): void {
    this.db.mutate((d) => {
      const e = d.emergencies.find((x) => x.id === id);
      if (!e || e.status !== 'pending') return;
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
      if (!e || e.status !== 'pending') return;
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
      if (!e || e.status !== 'pending') return;
      e.status = 'cancelled';
      e.decided_at = new Date().toISOString();
      this.db.log(actorId, { action: 'Cancelled emergency', entity: 'emergency', entity_id: e.id, detail: e.reference }, d);
    });
  }
}
