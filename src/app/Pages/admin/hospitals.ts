import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { DbService } from '../../core/services/db.service';
import { AuthService } from '../../core/services/auth.service';
import { HospitalService } from '../../core/services/hospital.service';
import { ToastService } from '../../core/services/toast.service';
import { LocationService } from '../../core/services/location.service';
import { uid } from '../../core/utils';
import { Paged, PagerComponent } from '../../shared/pager';

type Field = 'name' | 'address' | 'city' | 'latitude' | 'longitude' | 'emergency_phone' | 'beds_total';

/** Pattern 1 — List / Index, with registration in a slide-over. */
@Component({
  selector: 'app-admin-hospitals',
  imports: [DatePipe, ReactiveFormsModule, PagerComponent],
  templateUrl: './hospitals.html',
  styleUrl: '../hospital/queue.css',
})
export class AdminHospitalsPage {
  private readonly db = inject(DbService);
  private readonly auth = inject(AuthService);
  protected readonly hs = inject(HospitalService);
  private readonly toast = inject(ToastService);
  protected readonly loc = inject(LocationService);

  protected readonly query = signal('');
  protected readonly open = signal(false);
  protected readonly submitted = signal(false);

  protected readonly form = inject(FormBuilder).nonNullable.group({
    name: ['', [Validators.required, Validators.minLength(3)]],
    address: ['', Validators.required],
    city: [this.loc.city(), Validators.required],
    latitude: [this.loc.meta().lat, [Validators.required, Validators.min(-90), Validators.max(90)]],
    longitude: [this.loc.meta().lng, [Validators.required, Validators.min(-180), Validators.max(180)]],
    emergency_phone: ['', [Validators.required, Validators.pattern(/^\+?[0-9\s-]{10,16}$/)]],
    beds_total: [20, [Validators.required, Validators.min(1)]],
  });

  protected readonly messages: Record<Field, string> = {
    name: 'Enter the hospital’s official name.',
    address: 'Enter the street address.',
    city: 'Choose a city.',
    latitude: 'Enter a latitude between -90 and 90, e.g. 6.5244.',
    longitude: 'Enter a longitude between -180 and 180, e.g. 3.3792.',
    emergency_phone: 'Enter a phone number like +234 803 123 4567.',
    beds_total: 'Enter at least 1 bed.',
  };

  /** Ten rows per page. */

  protected readonly pg = new Paged(() => this.rows(), 10, () => this.query());

  protected readonly rows = computed(() => {
    const q = this.query().trim().toLowerCase();
    return this.db
      .hospitals()
      .filter((h) => !q || (h.name + ' ' + h.address + ' ' + h.city).toLowerCase().includes(q))
      .map((h) => ({
        h,
        depts: this.db.departments().filter((d) => d.hospital_id === h.id).length,
        doctors: this.db.profiles().filter((p) => p.role === 'doctor' && p.hospital_id === h.id).length,
      }));
  });

  protected bad(f: Field): boolean {
    const c = this.form.controls[f];
    return c.invalid && (c.touched || this.submitted());
  }

  protected async toggleIntake(id: string, active: boolean): Promise<void> {
    try {
      await this.hs.setIntake(id, !active, this.auth.user()!.id);
    } catch (e) {
      this.toast.show((e as Error).message, 'danger');
    }
  }

  protected onCityChange(city: string): void {
    const opt = this.loc.options.find((o) => o.city === city);
    if (!opt) return;
    if (!this.form.controls.latitude.dirty) this.form.controls.latitude.setValue(opt.lat);
    if (!this.form.controls.longitude.dirty) this.form.controls.longitude.setValue(opt.lng);
  }

  protected async save(): Promise<void> {
    this.submitted.set(true);
    if (this.form.invalid) return;
    const v = this.form.getRawValue();
    try {
      await this.hs.addHospital(
        { id: uid(), ...v, is_intake_active: true, beds_available: v.beds_total, icu_available: 0, created_at: new Date().toISOString() },
        this.auth.user()!.id,
      );
    } catch (e) {
      this.toast.show((e as Error).message, 'danger');
      return;
    }
    this.toast.show(`Registered ${v.name}. It now appears in booking and referrals.`, 'success');
    const meta = this.loc.meta();
    this.form.reset({ name: '', address: '', city: meta.city, latitude: meta.lat, longitude: meta.lng, emergency_phone: '', beds_total: 20 });
    this.submitted.set(false);
    this.open.set(false);
  }
}
