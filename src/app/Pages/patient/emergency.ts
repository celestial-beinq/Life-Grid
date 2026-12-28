import { Component, afterNextRender, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { EmergencyService } from '../../core/services/emergency.service';
import { HospitalService } from '../../core/services/hospital.service';
import { DbService } from '../../core/services/db.service';
import { ToastService } from '../../core/services/toast.service';
import { LocationService } from '../../core/services/location.service';
import { Severity, TRIAGE_CATEGORIES } from '../../core/models';
import { StatusComponent } from '../../shared/status';
import { categoryLabel } from '../../shared/labels';
import { cityOfLga, lgaGroups } from '../../core/lga';
import { relativeTime } from '../../core/utils';

type GeoState = 'locating' | 'found' | 'failed' | 'approx';

/** Pattern 3 — Form. UC-08 steps 1–4. High-contrast, single primary action. */
@Component({
  selector: 'app-emergency',
  imports: [FormsModule, RouterLink, DatePipe, StatusComponent],
  templateUrl: './emergency.html',
  styleUrl: './emergency.css',
})
export class EmergencyPage {
  private readonly auth = inject(AuthService);
  private readonly emergencies = inject(EmergencyService);
  private readonly hs = inject(HospitalService);
  private readonly db = inject(DbService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  protected readonly loc = inject(LocationService);

  protected readonly categories = TRIAGE_CATEGORIES;
  protected readonly categoryLabel = categoryLabel;
  protected readonly relativeTime = relativeTime;
  protected readonly severities: { id: Severity; label: string; hint: string }[] = [
    { id: 'critical', label: 'Critical', hint: 'Unconscious, not breathing well, heavy bleeding' },
    { id: 'urgent', label: 'Urgent', hint: 'Severe pain or getting worse quickly' },
    { id: 'standard', label: 'Stable', hint: 'Needs care today but is stable' },
  ];

  protected readonly geo = signal<GeoState>('locating');
  protected readonly coords = signal({ lat: this.loc.meta().lat, lng: this.loc.meta().lng });
  protected readonly accuracy = signal<number | null>(null);

  /** The patient's local government area, or '' if they haven't said. */
  protected readonly lga = signal('');
  protected readonly lgaOptions = computed(() => lgaGroups(this.geo() === 'approx' ? this.loc.city() : null));

  protected readonly category = signal<string | null>(null);
  protected readonly severity = signal<Severity | null>(null);
  protected readonly symptoms = signal('');
  protected readonly hospitalId = signal<string | null>(null);
  protected readonly tried = signal(false);
  protected readonly sending = signal(false);

  protected readonly options = computed(() => {
    this.db.hospitals();
    const { lat, lng } = this.coords();
    const city = cityOfLga(this.lga()) ?? (this.geo() === 'found' ? null : this.loc.city());
    return this.hs.byLga(lat, lng, { lga: this.lga(), city }).slice(0, 5);
  });

  protected readonly lgaHasHospital = computed(() =>
    this.options().some((o) => o.hospital.lga === this.lga() && o.hospital.is_intake_active && o.hospital.beds_available > 0),
  );

  /** Default to the first facility that is taking patients and has a bed. */
  protected readonly selected = computed(
    () => this.hospitalId() ?? this.options().find((o) => o.hospital.is_intake_active && o.hospital.beds_available > 0)?.hospital.id ?? null,
  );

  protected readonly recent = computed(() => {
    this.db.emergencies();
    return this.emergencies.forPatient(this.auth.user()!.id).slice(0, 5);
  });

  protected readonly missing = computed(() => {
    const m: string[] = [];
    if (!this.category()) m.push('what’s happening');
    if (!this.severity()) m.push('how serious it is');
    if (this.symptoms().trim().length < 10) m.push('a short description');
    if (!this.selected()) m.push('a hospital');
    return m;
  });

  constructor() {
    afterNextRender(() => this.locate());
  }

  protected locate(): void {
    if (!('geolocation' in navigator)) {
      this.geo.set('failed');
      return;
    }
    this.geo.set('locating');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        this.coords.set({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        this.accuracy.set(Math.round(pos.coords.accuracy));
        this.geo.set('found');
      },
      () => this.geo.set('failed'),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  }

  protected useApprox(city?: string): void {
    if (city) this.loc.setCity(city);
    const { lat, lng } = this.loc.meta();
    this.coords.set({ lat, lng });
    this.accuracy.set(null);
    this.hospitalId.set(null);
    if (cityOfLga(this.lga()) !== this.loc.city()) this.lga.set('');
    this.geo.set('approx');
  }

  protected pickLga(lga: string): void {
    this.lga.set(lga);
    this.hospitalId.set(null);
  }

  protected async send(): Promise<void> {
    this.tried.set(true);
    if (this.missing().length || this.sending()) return;
    this.sending.set(true);
    const { lat, lng } = this.coords();
    let req;
    try {
      req = await this.emergencies.submit({
      patient_id: this.auth.user()!.id,
      hospital_id: this.selected()!,
      triage_category: this.category()!,
      severity: this.severity()!,
      symptoms: this.symptoms().trim(),
      patient_lat: lat,
      patient_lng: lng,
      });
    } catch (e) {
      this.toast.show((e as Error).message, 'danger');
      this.sending.set(false);
      return;
    }
    this.toast.show(`Request ${req.reference} sent. The triage team has been alerted.`, 'success');
    this.router.navigate(['/patient/emergency', req.id]);
  }
}
