import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DomSanitizer } from '@angular/platform-browser';
import { EmergencyService } from '../../core/services/emergency.service';
import { HospitalService, fullName } from '../../core/services/hospital.service';
import { AuthService } from '../../core/services/auth.service';
import { DbService } from '../../core/services/db.service';
import { ToastService } from '../../core/services/toast.service';
import { DECLINE_REASONS, EmergencyRequest } from '../../core/models';
import { distanceKm, driveMinutes, googleEmbedUrl, minutesSince, todayISO } from '../../core/utils';
import { SeverityComponent } from '../../shared/severity';
import { StatusComponent } from '../../shared/status';
import { ConfirmDialogComponent } from '../../shared/confirm-dialog';
import { categoryLabel } from '../../shared/labels';

type View = 'pending' | 'decided';
const SEV_RANK = { critical: 0, urgent: 1, standard: 2 } as const;

/** Pattern 8 — Split pane. FR-08/FR-09: review, accept or decline with reason. */
@Component({
  selector: 'app-triage',
  imports: [DatePipe, FormsModule, SeverityComponent, StatusComponent, ConfirmDialogComponent],
  templateUrl: './triage.html',
  styleUrl: './triage.css',
})
export class TriagePage {
  private readonly emergencies = inject(EmergencyService);
  protected readonly hs = inject(HospitalService);
  private readonly auth = inject(AuthService);
  private readonly db = inject(DbService);
  private readonly toast = inject(ToastService);
  private readonly sanitizer = inject(DomSanitizer);

  protected readonly fullName = fullName;
  protected readonly categoryLabel = categoryLabel;
  protected readonly reasons = DECLINE_REASONS;

  protected readonly view = signal<View>('pending');
  protected readonly selectedId = signal<string | null>(null);
  protected readonly declining = signal(false);
  protected readonly reason = signal(DECLINE_REASONS[0]);
  protected readonly otherReason = signal('');

  protected readonly hospitalId = computed(() => this.auth.user()!.hospital_id!);
  protected readonly hospital = computed(() => this.hs.hospital(this.hospitalId()));

  private readonly all = computed(() => {
    this.db.emergencies();
    return this.emergencies.forHospital(this.hospitalId());
  });
  protected readonly pending = computed(() =>
    this.all()
      .filter((e) => e.status === 'pending')
      .sort((a, b) => SEV_RANK[a.severity] - SEV_RANK[b.severity] || a.created_at.localeCompare(b.created_at)),
  );
  protected readonly decided = computed(() =>
    this.all().filter((e) => e.status !== 'pending' && (e.decided_at ?? e.created_at).slice(0, 10) === todayISO()),
  );
  protected readonly list = computed(() => (this.view() === 'pending' ? this.pending() : this.decided()));

  protected readonly selected = computed<EmergencyRequest | undefined>(() => {
    const id = this.selectedId();
    return this.list().find((e) => e.id === id) ?? this.list()[0];
  });

  protected readonly mapUrl = computed(() => {
    const e = this.selected();
    return e ? this.sanitizer.bypassSecurityTrustResourceUrl(googleEmbedUrl(e.patient_lat, e.patient_lng, 15)) : null;
  });

  protected readonly finalReason = computed(() => (this.reason() === 'Other' ? this.otherReason().trim() : this.reason()));

  protected age(e: EmergencyRequest): number {
    return minutesSince(e.created_at, this.db.now());
  }

  protected distance(e: EmergencyRequest) {
    const h = this.hospital();
    if (!h) return null;
    const km = distanceKm(e.patient_lat, e.patient_lng, h.latitude, h.longitude);
    return { km, minutes: driveMinutes(km) };
  }

  protected patient(e: EmergencyRequest) {
    return this.hs.profile(e.patient_id);
  }

  protected referredFrom(e: EmergencyRequest) {
    const prev = this.emergencies.get(e.referred_from_id);
    return prev ? this.hs.hospital(prev.hospital_id) : undefined;
  }

  protected accept(e: EmergencyRequest): void {
    try {
      this.emergencies.accept(e.id, this.auth.user()!.id);
    } catch (err) {
      this.toast.show((err as Error).message, 'danger');
      return;
    }
    const updated = this.emergencies.get(e.id);
    this.toast.show(`Accepted ${e.reference} as ${updated?.token_code}. The patient has been told to come in.`, 'success');
    this.selectedId.set(null);
  }

  protected confirmDecline(): void {
    const e = this.selected();
    if (!e || !this.finalReason()) return;
    try {
      this.emergencies.decline(e.id, this.finalReason(), this.auth.user()!.id);
    } catch (err) {
      this.toast.show((err as Error).message, 'danger');
      return;
    }
    this.declining.set(false);
    this.otherReason.set('');
    this.toast.show(`Declined ${e.reference}. The patient is seeing nearby hospitals with space.`);
    this.selectedId.set(null);
  }
}
