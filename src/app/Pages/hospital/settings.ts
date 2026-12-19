import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../core/services/auth.service';
import { HospitalService } from '../../core/services/hospital.service';
import { ToastService } from '../../core/services/toast.service';
import { ConfirmDialogComponent } from '../../shared/confirm-dialog';

/** Pattern 5 — Settings: configures the facility, not individual records. */
@Component({
  selector: 'app-facility-settings',
  imports: [FormsModule, ConfirmDialogComponent],
  template: `
    <div class="page page-narrow">
      <div class="page-head">
        <div>
          <h1>Facility settings</h1>
          <p>What patients and the referral engine see about {{ hospital()?.name }}.</p>
        </div>
      </div>

      @if (hospital(); as h) {
        <section class="panel mb-4" aria-labelledby="intake-h">
          <div class="panel-pad row-set">
            <div>
              <h2 id="intake-h" class="set-h">Accept emergency requests</h2>
              <p class="set-sub">
                @if (h.is_intake_active) {
                  Patients nearby can send you requests. Turn this off when you’re full so they’re routed elsewhere.
                } @else {
                  Paused. Patients are sent to other hospitals and you won’t get new requests.
                }
              </p>
            </div>
            <div class="form-check form-switch m-0">
              <input class="form-check-input" type="checkbox" role="switch" id="intake" [checked]="h.is_intake_active"
                     (click)="toggleIntake($event, h.is_intake_active)" aria-describedby="intake-h" />
              <label class="visually-hidden" for="intake">Accept emergency requests</label>
            </div>
          </div>
        </section>

        <form class="panel" (ngSubmit)="saveCapacity()" novalidate aria-labelledby="cap-h">
          <div class="panel-head"><h2 id="cap-h">Capacity and contact</h2></div>
          <div class="panel-pad">
            <p class="set-sub mb-3">Shown to patients choosing where to go, and used to rank referral suggestions.</p>
            <div class="row g-3">
              <div class="col-sm-4">
                <label class="form-label" for="bt">Total beds</label>
                <input id="bt" type="number" min="0" class="form-control" name="bt" [ngModel]="total()" (ngModelChange)="total.set(+$event); dirty.set(true)" />
              </div>
              <div class="col-sm-4">
                <label class="form-label" for="ba">Beds free now</label>
                <input id="ba" type="number" min="0" class="form-control" name="ba" [ngModel]="free()" (ngModelChange)="free.set(+$event); dirty.set(true)"
                       [class.is-invalid]="free() > total()" aria-describedby="ba-err" />
                @if (free() > total()) { <div class="invalid-feedback d-block" id="ba-err">Can’t be more than total beds.</div> }
              </div>
              <div class="col-sm-4">
                <label class="form-label" for="icu">ICU beds free</label>
                <input id="icu" type="number" min="0" class="form-control" name="icu" [ngModel]="icu()" (ngModelChange)="icu.set(+$event); dirty.set(true)" />
              </div>
              <div class="col-12">
                <label class="form-label" for="ph">24/7 emergency line</label>
                <input id="ph" type="tel" class="form-control" name="ph" [ngModel]="phone()" (ngModelChange)="phone.set($event); dirty.set(true)" />
              </div>
            </div>
          </div>
          <div class="panel-foot d-flex justify-content-end">
            <button type="submit" class="btn btn-primary" [disabled]="!dirty() || free() > total()">Save capacity</button>
          </div>
        </form>
      }
    </div>

    @if (confirmPause()) {
      <app-confirm-dialog title="Pause emergency intake?"
        body="New emergency requests will go to other hospitals until you turn this back on. Requests already waiting stay on your triage desk."
        confirmLabel="Pause intake" cancelLabel="Keep accepting" [danger]="true"
        (confirm)="setIntake(false)" (cancel)="confirmPause.set(false)" />
    }
  `,
  styles: `
    .row-set { display: flex; justify-content: space-between; align-items: flex-start; gap: 1.5rem; }
    .set-h { font-size: var(--text-body); margin-bottom: .25rem; }
    .set-sub { color: var(--ink-2); font-size: var(--text-secondary); margin: 0; }
  `,
})
export class FacilitySettingsPage {
  private readonly auth = inject(AuthService);
  private readonly hs = inject(HospitalService);
  private readonly toast = inject(ToastService);

  protected readonly hospital = computed(() => this.hs.hospital(this.auth.user()!.hospital_id));
  protected readonly confirmPause = signal(false);
  protected readonly dirty = signal(false);
  protected readonly total = signal(this.hospital()?.beds_total ?? 0);
  protected readonly free = signal(this.hospital()?.beds_available ?? 0);
  protected readonly icu = signal(this.hospital()?.icu_available ?? 0);
  protected readonly phone = signal(this.hospital()?.emergency_phone ?? '');

  protected toggleIntake(ev: Event, active: boolean): void {
    if (active) {
      ev.preventDefault();
      this.confirmPause.set(true);
    } else {
      this.setIntake(true);
    }
  }

  protected async setIntake(on: boolean): Promise<void> {
    this.confirmPause.set(false);
    try {
      await this.hs.setIntake(this.hospital()!.id, on, this.auth.user()!.id);
    } catch (e) {
      this.toast.show((e as Error).message, 'danger');
      return;
    }
    this.toast.show(on ? 'Emergency intake resumed.' : 'Emergency intake paused.', 'success');
  }

  protected async saveCapacity(): Promise<void> {
    if (this.free() > this.total()) return;
    try {
      await this.hs.updateCapacity(
        this.hospital()!.id,
        { beds_total: this.total(), beds_available: this.free(), icu_available: this.icu(), emergency_phone: this.phone().trim() },
        this.auth.user()!.id,
      );
    } catch (e) {
      this.toast.show((e as Error).message, 'danger');
      return;
    }
    this.dirty.set(false);
    this.toast.show('Capacity saved.', 'success');
  }
}
