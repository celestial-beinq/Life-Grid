import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Hospital } from '../../core/models';
import { DbService } from '../../core/services/db.service';
import { HospitalService, bedsAge } from '../../core/services/hospital.service';
import { ToastService } from '../../core/services/toast.service';
import { LocationService, normalizeLocationCity } from '../../core/services/location.service';
import { Paged, PagerComponent } from '../../shared/pager';
import { ConfirmDialogComponent } from '../../shared/confirm-dialog';
import { lgasFor } from '../../core/lga';

type Field = 'name' | 'address' | 'city' | 'lga' | 'latitude' | 'longitude' | 'emergency_phone' | 'beds_total' | 'beds_available' | 'icu_available';

/** Pattern 1 — List / Index, with registration and editing in a slide-over. */
@Component({
  selector: 'app-admin-hospitals',
  imports: [DatePipe, ReactiveFormsModule, PagerComponent, ConfirmDialogComponent],
  templateUrl: './hospitals.html',
  styleUrl: '../hospital/queue.css',
})
export class AdminHospitalsPage {
  private readonly db = inject(DbService);
  protected readonly hs = inject(HospitalService);
  private readonly toast = inject(ToastService);
  protected readonly loc = inject(LocationService);

  protected readonly query = signal('');
  protected readonly open = signal(false);
  protected readonly submitted = signal(false);
  protected readonly busy = signal(false);
  /** The hospital being edited, or null when registering a new one. */
  protected readonly editing = signal<Hospital | null>(null);
  /** The hospital whose delete dialog is open. */
  protected readonly deleting = signal<Hospital | null>(null);

  protected readonly form = inject(FormBuilder).nonNullable.group({
    name: ['', [Validators.required, Validators.minLength(3)]],
    address: ['', Validators.required],
    city: [this.loc.city(), Validators.required],
    lga: ['', Validators.required],
    latitude: [this.loc.meta().lat, [Validators.required, Validators.min(-90), Validators.max(90)]],
    longitude: [this.loc.meta().lng, [Validators.required, Validators.min(-180), Validators.max(180)]],
    emergency_phone: ['', [Validators.required, Validators.pattern(/^\+?[0-9\s-]{10,16}$/)]],
    beds_total: [20, [Validators.required, Validators.min(1)]],
    beds_available: [20, [Validators.required, Validators.min(0)]],
    icu_available: [0, [Validators.required, Validators.min(0)]],
  });

  protected readonly messages: Record<Field, string> = {
    name: 'Enter the hospital’s official name.',
    address: 'Enter the street address.',
    city: 'Choose a city.',
    lga: 'Choose the local government area.',
    latitude: 'Enter a latitude between -90 and 90, e.g. 6.5244.',
    longitude: 'Enter a longitude between -180 and 180, e.g. 3.3792.',
    emergency_phone: 'Enter a phone number like +234 803 123 4567.',
    beds_total: 'Enter at least 1 bed.',
    beds_available: 'Enter free beds from 0 up to the total.',
    icu_available: 'Enter ICU beds from 0 up to the total.',
  };

  /** Ten rows per page. */

  protected readonly pg = new Paged(() => this.rows(), 10, () => this.query());

  protected readonly rows = computed(() => {
    const q = this.query().trim().toLowerCase();
    return this.db
      .hospitals()
      .filter((h) => !q || [h.name, h.address, h.city, h.lga ?? ''].join(' ').toLowerCase().includes(q))
      .map((h) => ({
        h,
        depts: this.db.departments().filter((d) => d.hospital_id === h.id).length,
        doctors: this.db.profiles().filter((p) => p.role === 'doctor' && p.hospital_id === h.id).length,
      }));
  });

  /** How long ago the hospital's own staff last updated the bed count. */
  protected bedsAge(h: Hospital) {
    return bedsAge(h, this.db.now());
  }

  protected bad(f: Field): boolean {
    const c = this.form.controls[f];
    const v = this.form.getRawValue();
    const overTotal = (f === 'beds_available' || f === 'icu_available') && Number(c.value) > Number(v.beds_total);
    return (c.invalid || overTotal) && (c.touched || this.submitted());
  }

  protected openNew(): void {
    const meta = this.loc.meta();
    this.editing.set(null);
    this.form.reset({ name: '', address: '', city: meta.city, lga: '', latitude: meta.lat, longitude: meta.lng, emergency_phone: '', beds_total: 20, beds_available: 20, icu_available: 0 });
    this.submitted.set(false);
    this.open.set(true);
  }

  protected openEdit(h: Hospital): void {
    this.editing.set(h);
    this.form.reset({
      name: h.name, address: h.address, city: normalizeLocationCity(h.city) ?? this.loc.city(), lga: h.lga ?? '', latitude: h.latitude, longitude: h.longitude,
      emergency_phone: h.emergency_phone, beds_total: h.beds_total, beds_available: h.beds_available, icu_available: h.icu_available,
    });
    this.submitted.set(false);
    this.open.set(true);
  }

  protected close(): void {
    this.open.set(false);
    this.editing.set(null);
  }

  /** Why this hospital can't be deleted, or null. The server checks again, including records older than those loaded here. */
  protected deleteBlock(h: Hospital): string | null {
    const here = (x: { hospital_id?: string }) => x.hospital_id === h.id;
    if (this.db.appointments().some(here) || this.db.queues().some(here) || this.db.emergencies().some(here)) {
      return 'It has patient records (appointments, visits or emergencies), and deleting it would lose them.';
    }
    const staff = this.db.profiles().filter(here).length;
    if (!staff) return null;
    return `It still has ${staff} staff ${staff === 1 ? 'account' : 'accounts'}. Move them to another hospital in Users, then delete it.`;
  }

  protected async remove(h: Hospital): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      await this.hs.deleteHospital(h.id);
      this.toast.show(`Deleted ${h.name}.`, 'success');
    } catch (e) {
      this.toast.show((e as Error).message, 'danger');
    } finally {
      this.busy.set(false);
      this.deleting.set(null);
    }
  }

  protected async toggleIntake(id: string, active: boolean): Promise<void> {
    try {
      await this.hs.setIntake(id, !active);
    } catch (e) {
      this.toast.show((e as Error).message, 'danger');
    }
  }

  protected readonly lgasFor = lgasFor;

  protected onCityChange(city: string): void {
    this.form.controls.lga.setValue('');
    const opt = this.loc.options.find((o) => o.city === city);
    // Editing keeps the hospital's own map pin; only a new one starts at the city centre.
    if (!opt || this.editing()) return;
    if (!this.form.controls.latitude.dirty) this.form.controls.latitude.setValue(opt.lat);
    if (!this.form.controls.longitude.dirty) this.form.controls.longitude.setValue(opt.lng);
  }

  protected async save(): Promise<void> {
    this.submitted.set(true);
    const editing = this.editing();
    if (this.form.invalid || this.busy()) return;
    if (editing && (this.bad('beds_available') || this.bad('icu_available'))) return;
    const v = this.form.getRawValue();
    this.busy.set(true);
    try {
      if (editing) await this.hs.updateHospital(editing.id, v);
      else await this.hs.addHospital({ ...v, is_intake_active: true, beds_available: v.beds_total, icu_available: 0 });
    } catch (e) {
      this.toast.show((e as Error).message, 'danger');
      return;
    } finally {
      this.busy.set(false);
    }
    this.toast.show(editing ? `Saved changes to ${v.name}.` : `Registered ${v.name}. It now appears in booking and referrals.`, 'success');
    this.submitted.set(false);
    this.close();
  }
}
