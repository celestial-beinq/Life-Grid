import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { DatePipe } from '@angular/common';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';

/** Pattern 5 — Settings. */
@Component({
  selector: 'app-profile',
  imports: [ReactiveFormsModule, DatePipe],
  template: `
    <div class="page page-narrow">
      <div class="page-head">
        <div>
          <h1>Profile</h1>
          <p>Your details and how we contact you.</p>
        </div>
      </div>

      <form class="panel" [formGroup]="form" (ngSubmit)="save()" novalidate>
        <div class="panel-head"><h2>Personal details</h2></div>
        <div class="panel-pad">
          <div class="row g-3">
            <div class="col-sm-6">
              <label class="form-label" for="pf-first">First name</label>
              <input id="pf-first" class="form-control" formControlName="first_name" [class.is-invalid]="bad('first_name')" />
              @if (bad('first_name')) { <div class="invalid-feedback d-block">Enter your first name.</div> }
            </div>
            <div class="col-sm-6">
              <label class="form-label" for="pf-last">Last name</label>
              <input id="pf-last" class="form-control" formControlName="last_name" [class.is-invalid]="bad('last_name')" />
              @if (bad('last_name')) { <div class="invalid-feedback d-block">Enter your last name.</div> }
            </div>
            <div class="col-sm-6">
              <label class="form-label" for="pf-phone">Phone number</label>
              <input id="pf-phone" type="tel" class="form-control" formControlName="phone_number" [class.is-invalid]="bad('phone_number')" aria-describedby="pf-phone-help" />
              @if (bad('phone_number')) {
                <div class="invalid-feedback d-block" id="pf-phone-help">Enter a phone number like +234 803 123 4567.</div>
              } @else {
                <div class="form-text" id="pf-phone-help">Queue calls and emergency updates come by SMS.</div>
              }
            </div>
            <div class="col-sm-6">
              <label class="form-label" for="pf-email">Email</label>
              <input id="pf-email" class="form-control" [value]="auth.user()?.email" readonly aria-describedby="pf-email-help" />
              <div class="form-text" id="pf-email-help">Your sign-in email can’t be changed here.</div>
            </div>
          </div>
        </div>
        <div class="panel-foot d-flex justify-content-between align-items-center gap-2 flex-wrap">
          <span class="text-meta">Member since {{ auth.user()?.created_at | date: 'MMMM y' }}</span>
          <button type="submit" class="btn btn-primary" [disabled]="form.pristine">Save changes</button>
        </div>
      </form>
    </div>
  `,
})
export class ProfilePage {
  protected readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly submitted = signal(false);
  private readonly u = this.auth.user()!;

  protected readonly form = inject(FormBuilder).nonNullable.group({
    first_name: [this.u.first_name, Validators.required],
    last_name: [this.u.last_name, Validators.required],
    phone_number: [this.u.phone_number, [Validators.required, Validators.pattern(/^\+?[0-9\s-]{10,16}$/)]],
  });

  protected bad(name: 'first_name' | 'last_name' | 'phone_number'): boolean {
    const c = this.form.controls[name];
    return c.invalid && (c.touched || this.submitted());
  }

  protected async save(): Promise<void> {
    this.submitted.set(true);
    if (this.form.invalid) return;
    try {
      await this.auth.updateProfile(this.form.getRawValue());
    } catch (e) {
      this.toast.show((e as Error).message, 'danger');
      return;
    }
    this.form.markAsPristine();
    this.toast.show('Changes saved.', 'success');
  }
}
