import { Component, computed, inject, signal } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { AuthService } from '../../core/services/auth.service';
import { DbService } from '../../core/services/db.service';
import { ToastService } from '../../core/services/toast.service';
import { ConfirmDialogComponent } from '../../shared/confirm-dialog';

function sameAs(c: AbstractControl): ValidationErrors | null {
  return c.get('password')?.value === c.get('confirm')?.value ? null : { mismatch: true };
}

/** Pattern 5 — Settings: the admin's own details and security, and the platform's connection. */
@Component({
  selector: 'app-admin-settings',
  imports: [ReactiveFormsModule, ConfirmDialogComponent],
  template: `
    <div class="page page-narrow">
      <div class="page-head">
        <div>
          <h1>Settings</h1>
          <p>Your admin account, its security and the connection to live data.</p>
        </div>
      </div>

      <form class="panel mb-4" [formGroup]="details" (ngSubmit)="saveDetails()" novalidate aria-labelledby="st-d">
        <div class="panel-head"><h2 id="st-d">Your details</h2></div>
        <div class="panel-pad">
          <div class="row g-3">
            <div class="col-sm-6">
              <label class="form-label" for="st-first">First name</label>
              <input id="st-first" class="form-control" formControlName="first_name" maxlength="60" autocomplete="given-name" [class.is-invalid]="badDetail('first_name')" aria-describedby="st-first-err" />
              @if (badDetail('first_name')) { <div class="invalid-feedback d-block" id="st-first-err">Enter your first name.</div> }
            </div>
            <div class="col-sm-6">
              <label class="form-label" for="st-last">Last name</label>
              <input id="st-last" class="form-control" formControlName="last_name" maxlength="60" autocomplete="family-name" [class.is-invalid]="badDetail('last_name')" aria-describedby="st-last-err" />
              @if (badDetail('last_name')) { <div class="invalid-feedback d-block" id="st-last-err">Enter your last name.</div> }
            </div>
            <div class="col-sm-6">
              <label class="form-label" for="st-phone">Phone number</label>
              <input id="st-phone" type="tel" class="form-control" formControlName="phone_number" autocomplete="tel" [class.is-invalid]="badDetail('phone_number')" aria-describedby="st-phone-err" />
              @if (badDetail('phone_number')) { <div class="invalid-feedback d-block" id="st-phone-err">Enter a phone number like 0803 123 4567.</div> }
            </div>
            <div class="col-sm-6">
              <label class="form-label" for="st-email">Email</label>
              <input id="st-email" class="form-control" [value]="auth.user()?.email" readonly aria-describedby="st-email-help" />
              <div class="form-text" id="st-email-help">Your sign-in email can’t be changed here.</div>
            </div>
          </div>
        </div>
        <div class="panel-foot d-flex justify-content-end">
          <button type="submit" class="btn btn-primary" [disabled]="details.pristine || busy() === 'details'">{{ busy() === 'details' ? 'Saving…' : 'Save details' }}</button>
        </div>
      </form>

      <form class="panel mb-4" [formGroup]="pw" (ngSubmit)="savePassword()" novalidate aria-labelledby="st-p">
        <div class="panel-head">
          <h2 id="st-p">Password</h2>
          <button type="button" class="btn btn-sm btn-ghost" (click)="showPw.set(!showPw())" [attr.aria-pressed]="showPw()">
            <i class="bi" [class.bi-eye]="!showPw()" [class.bi-eye-slash]="showPw()" aria-hidden="true"></i> {{ showPw() ? 'Hide passwords' : 'Show passwords' }}
          </button>
        </div>
        <div class="panel-pad">
          @if (pwError(); as msg) {
            <div class="callout callout-danger mb-3" role="alert"><i class="bi bi-exclamation-circle" aria-hidden="true"></i><span>{{ msg }}</span></div>
          }
          <!-- Lets password managers match the change to this account. -->
          <input type="text" class="d-none" autocomplete="username" [value]="auth.user()?.email" readonly tabindex="-1" aria-hidden="true" />
          <div class="row g-3">
            <div class="col-12">
              <label class="form-label" for="st-cur">Current password</label>
              <input id="st-cur" [type]="showPw() ? 'text' : 'password'" class="form-control" formControlName="current" autocomplete="current-password" maxlength="128"
                     [class.is-invalid]="badPw('current')" aria-describedby="st-cur-err" (input)="pwError.set(null)" />
              @if (badPw('current')) { <div class="invalid-feedback d-block" id="st-cur-err">Enter your current password.</div> }
            </div>
            <div class="col-sm-6">
              <label class="form-label" for="st-new">New password</label>
              <input id="st-new" [type]="showPw() ? 'text' : 'password'" class="form-control" formControlName="password" autocomplete="new-password" maxlength="72"
                     [class.is-invalid]="badPw('password')" aria-describedby="st-new-help" (input)="pwError.set(null)" />
              @if (badPw('password')) { <div class="invalid-feedback d-block" id="st-new-help">Use at least 8 characters.</div> }
              @else { <div class="form-text" id="st-new-help">At least 8 characters.</div> }
            </div>
            <div class="col-sm-6">
              <label class="form-label" for="st-again">Type it again</label>
              <input id="st-again" [type]="showPw() ? 'text' : 'password'" class="form-control" formControlName="confirm" autocomplete="new-password" maxlength="72"
                     [class.is-invalid]="mismatch()" aria-describedby="st-again-err" (input)="pwError.set(null)" />
              @if (mismatch()) { <div class="invalid-feedback d-block" id="st-again-err">The two passwords don’t match.</div> }
            </div>
          </div>
        </div>
        <div class="panel-foot d-flex justify-content-end">
          <button type="submit" class="btn btn-primary" [disabled]="busy() === 'password'">{{ busy() === 'password' ? 'Changing…' : 'Change password' }}</button>
        </div>
      </form>

      <section class="panel mb-4" aria-labelledby="st-s">
        <div class="panel-pad row-set">
          <div>
            <h2 id="st-s" class="set-h">Signed-in devices</h2>
            <p class="set-sub">Signed in on a shared or lost device? Sign out everywhere except here. Other devices lose access within an hour.</p>
          </div>
          <button type="button" class="btn btn-quiet text-nowrap" [disabled]="busy() === 'devices'" (click)="confirmOthers.set(true)">Sign out other devices</button>
        </div>
      </section>

      <section class="panel" aria-labelledby="st-c">
        <div class="panel-pad row-set">
          <div>
            <h2 id="st-c" class="set-h">Live data</h2>
            <p class="set-sub">
              @if (db.loadError(); as why) { <span class="off">Not connected.</span> {{ why }} }
              @else { Connected. {{ summary() }} }
            </p>
          </div>
          <button type="button" class="btn btn-quiet text-nowrap" [disabled]="busy() === 'refresh'" (click)="reload()">{{ busy() === 'refresh' ? 'Reloading…' : 'Reload data' }}</button>
        </div>
      </section>
    </div>

    @if (confirmOthers()) {
      <app-confirm-dialog title="Sign out other devices?"
        body="Every other browser and phone using this admin account has to sign in again. You stay signed in here."
        confirmLabel="Sign out other devices" cancelLabel="Cancel"
        (confirm)="signOutOthers()" (cancel)="confirmOthers.set(false)" />
    }
  `,
  styles: `
    .row-set { display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem 1.5rem; }
    .set-h { font-size: var(--text-body); letter-spacing: 0; margin-bottom: .25rem; }
    .set-sub { color: var(--ink-2); font-size: var(--text-secondary); margin: 0; }
    .off { color: var(--emergency); font-weight: 500; }
    @media (max-width: 575.98px) { .row-set { flex-direction: column; } }
  `,
})
export class AdminSettingsPage {
  protected readonly auth = inject(AuthService);
  protected readonly db = inject(DbService);
  private readonly toast = inject(ToastService);
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly u = this.auth.user()!;

  protected readonly busy = signal<'details' | 'password' | 'devices' | 'refresh' | null>(null);
  protected readonly detailsTried = signal(false);
  protected readonly pwTried = signal(false);
  protected readonly pwError = signal<string | null>(null);
  protected readonly showPw = signal(false);
  protected readonly confirmOthers = signal(false);

  protected readonly details = this.fb.group({
    first_name: [this.u.first_name, [Validators.required, Validators.pattern(/\S/)]],
    last_name: [this.u.last_name, [Validators.required, Validators.pattern(/\S/)]],
    phone_number: [this.u.phone_number, [Validators.required, Validators.pattern(/^\+?[0-9\s-]{10,16}$/)]],
  });
  protected readonly pw = this.fb.group(
    { current: ['', Validators.required], password: ['', [Validators.required, Validators.minLength(8)]], confirm: [''] },
    { validators: sameAs },
  );

  protected readonly summary = computed(() => {
    const n = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`;
    return `${n(this.db.hospitals().length, 'hospital')} and ${n(this.db.profiles().filter((p) => !p.is_guest).length, 'account')} loaded. Pages update on their own.`;
  });

  protected badDetail(f: 'first_name' | 'last_name' | 'phone_number'): boolean {
    const c = this.details.controls[f];
    return c.invalid && (c.touched || this.detailsTried());
  }

  protected badPw(f: 'current' | 'password'): boolean {
    const c = this.pw.controls[f];
    return c.invalid && ((c.touched && c.dirty) || this.pwTried());
  }

  protected mismatch(): boolean {
    return !!this.pw.errors?.['mismatch'] && (this.pw.controls.confirm.touched || this.pwTried());
  }

  protected async saveDetails(): Promise<void> {
    this.detailsTried.set(true);
    if (this.details.invalid || this.busy()) return;
    this.busy.set('details');
    try {
      await this.auth.updateProfile(this.details.getRawValue());
      this.details.markAsPristine();
      this.toast.show('Details saved.', 'success');
    } catch (e) {
      this.toast.show((e as Error).message, 'danger');
    } finally {
      this.busy.set(null);
    }
  }

  protected async savePassword(): Promise<void> {
    this.pwTried.set(true);
    this.pwError.set(null);
    if (this.pw.invalid || this.busy()) return;
    const v = this.pw.getRawValue();
    this.busy.set('password');
    try {
      await this.auth.changePassword(v.password, v.current);
      this.pw.reset();
      this.pwTried.set(false);
      this.showPw.set(false);
      this.toast.show('Password changed. Use it the next time you sign in.', 'success');
    } catch (e) {
      this.pwError.set((e as Error).message);
    } finally {
      this.busy.set(null);
    }
  }

  protected async signOutOthers(): Promise<void> {
    this.confirmOthers.set(false);
    if (this.busy()) return;
    this.busy.set('devices');
    try {
      await this.auth.signOutOthers();
      this.toast.show('Other devices are signed out.', 'success');
    } catch (e) {
      this.toast.show((e as Error).message, 'danger');
    } finally {
      this.busy.set(null);
    }
  }

  protected async reload(): Promise<void> {
    if (this.busy()) return;
    this.busy.set('refresh');
    try {
      await this.db.refresh();
      if (!this.db.loadError()) this.toast.show('Data reloaded.', 'success');
    } catch {
      /* the reason shows in this section */
    } finally {
      this.busy.set(null);
    }
  }
}
