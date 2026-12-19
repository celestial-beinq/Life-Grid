import { Component, computed, inject, input, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { DomSanitizer } from '@angular/platform-browser';
import { Router, RouterLink } from '@angular/router';
import { EmergencyService } from '../../core/services/emergency.service';
import { HospitalService } from '../../core/services/hospital.service';
import { AuthService } from '../../core/services/auth.service';
import { DbService } from '../../core/services/db.service';
import { ToastService } from '../../core/services/toast.service';
import { EmergencyRequest } from '../../core/models';
import { StatusComponent } from '../../shared/status';
import { SeverityComponent } from '../../shared/severity';
import { TicketComponent } from '../../shared/ticket';
import { ConfirmDialogComponent } from '../../shared/confirm-dialog';
import { categoryLabel } from '../../shared/labels';
import { directionsUrl, distanceKm, driveMinutes, googleEmbedUrl, minutesSince } from '../../core/utils';

/** Pattern 2 — Detail / Record for one emergency request (UC-08 + alt flow 5a–5c). */
@Component({
  selector: 'app-emergency-status',
  imports: [RouterLink, DatePipe, StatusComponent, SeverityComponent, TicketComponent, ConfirmDialogComponent],
  templateUrl: './emergency-status.html',
  styleUrl: './emergency-status.css',
})
export class EmergencyStatusPage {
  readonly id = input.required<string>();

  private readonly emergencies = inject(EmergencyService);
  protected readonly hs = inject(HospitalService);
  private readonly auth = inject(AuthService);
  private readonly db = inject(DbService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly sanitizer = inject(DomSanitizer);

  protected readonly categoryLabel = categoryLabel;
  protected readonly directionsUrl = directionsUrl;
  protected readonly cancelling = signal(false);

  protected readonly req = computed(() => {
    this.db.emergencies();
    const r = this.emergencies.get(this.id());
    return r && r.patient_id === this.auth.user()?.id ? r : undefined;
  });
  protected readonly hospital = computed(() => this.hs.hospital(this.req()?.hospital_id));
  protected readonly elapsed = computed(() => (this.req() ? minutesSince(this.req()!.created_at, this.db.now()) : 0));

  protected readonly distance = computed(() => {
    const r = this.req();
    const h = this.hospital();
    if (!r || !h) return null;
    const km = distanceKm(r.patient_lat, r.patient_lng, h.latitude, h.longitude);
    return { km, minutes: driveMinutes(km) };
  });

  protected readonly mapUrl = computed(() => {
    const h = this.hospital();
    return h ? this.sanitizer.bypassSecurityTrustResourceUrl(googleEmbedUrl(h.latitude, h.longitude, 16)) : null;
  });

  protected readonly referrals = computed(() => {
    this.db.hospitals();
    const r = this.req();
    return r && r.status === 'declined' ? this.emergencies.referralsFor(r) : [];
  });

  protected readonly rerouted = computed(() => {
    this.db.emergencies();
    const r = this.req();
    return r ? this.emergencies.childOf(r) : undefined;
  });

  /** Every request in this patient’s referral chain, oldest first. */
  protected readonly chain = computed(() => {
    this.db.emergencies();
    const out: EmergencyRequest[] = [];
    let cur = this.req();
    while (cur) {
      out.unshift(cur);
      cur = this.emergencies.get(cur.referred_from_id);
    }
    return out;
  });

  protected async reroute(hospitalId: string): Promise<void> {
    const r = this.req()!;
    let next;
    try {
      next = await this.emergencies.submit({
      patient_id: r.patient_id,
      hospital_id: hospitalId,
      triage_category: r.triage_category,
      severity: r.severity,
      symptoms: r.symptoms,
      patient_lat: r.patient_lat,
      patient_lng: r.patient_lng,
      referred_from_id: r.id,
      });
    } catch (e) {
      this.toast.show((e as Error).message, 'danger');
      return;
    }
    this.toast.show(`Sent to ${this.hs.hospital(hospitalId)?.name}. Waiting for their answer.`, 'success');
    this.router.navigate(['/patient/emergency', next.id]);
  }

  protected async cancel(): Promise<void> {
    this.cancelling.set(false);
    try {
      await this.emergencies.cancel(this.id(), this.auth.user()!.id);
    } catch (e) {
      this.toast.show((e as Error).message, 'danger');
      return;
    }
    this.toast.show('Request cancelled.');
  }
}
