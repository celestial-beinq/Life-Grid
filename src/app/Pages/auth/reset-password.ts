import { Component, inject, signal } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { AuthBrandComponent } from './auth-brand';

function sameAs(c: AbstractControl): ValidationErrors | null {
  return c.get('password')?.value === c.get('confirm')?.value ? null : { mismatch: true };
}

/**
 * Opened from the link in a "Forgot password" email. The link signs the person
 * in for this one purpose; they choose a new password here.
 */
@Component({
  selector: 'app-reset-password',
  imports: [ReactiveFormsModule, RouterLink, AuthBrandComponent],
  styleUrl: './auth.css',
  template: `
    <div class="frame">
      <app-auth-brand
        heading="A new password, and you’re back in."
        sub="Choose a password you haven’t used before. You’ll stay signed in on this device."
        caption="Patients & caregivers"
        captionSub="Reset by email" />

      <section class="form-side">
        <div class="form-wrap">
          @if (!auth.ready()) {
            <div class="head">
              <h1>Checking your link…</h1>
              <p>This takes a moment.</p>
            </div>
          } @else if (auth.recovering() && auth.user()) {
            <div class="head">
              <h1>Choose a new password</h1>
              <p>For {{ auth.user()?.email }}.</p>
            </div>

            @if (error(); as msg) {
              <div class="alert-box" role="alert"><i class="bi bi-exclamation-circle" aria-hidden="true"></i><span>{{ msg }}</span></div>
            }

            <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
              <div class="field">
                <label for="rp-new">New password</label>
                <div class="input-ico has-toggle">
                  <i class="bi bi-lock" aria-hidden="true"></i>
                  <input id="rp-new" [type]="showPw() ? 'text' : 'password'" formControlName="password" autocomplete="new-password" maxlength="72"
                         placeholder="At least 8 characters" [class.bad]="bad()" aria-describedby="rp-new-err" (input)="error.set(null)" />
                  <button type="button" class="toggle" (click)="showPw.set(!showPw())"
                          [attr.aria-label]="showPw() ? 'Hide password' : 'Show password'" [attr.aria-pressed]="showPw()">
                    <i class="bi" [class.bi-eye]="!showPw()" [class.bi-eye-slash]="showPw()" aria-hidden="true"></i>
                  </button>
                </div>
                @if (bad()) { <p class="err" id="rp-new-err">Use at least 8 characters.</p> }
              </div>

              <div class="field">
                <label for="rp-again">Type it again</label>
                <div class="input-ico">
                  <i class="bi bi-lock" aria-hidden="true"></i>
                  <input id="rp-again" [type]="showPw() ? 'text' : 'password'" formControlName="confirm" autocomplete="new-password" maxlength="72"
                         [class.bad]="mismatch()" aria-describedby="rp-again-err" (input)="error.set(null)" />
                </div>
                @if (mismatch()) { <p class="err" id="rp-again-err">The two passwords don’t match.</p> }
              </div>

              <button type="submit" class="submit" [disabled]="busy()">{{ busy() ? 'Saving…' : 'Save new password' }}</button>
            </form>
          } @else {
            <div class="head">
              <h1>This link has expired</h1>
              <p>{{ auth.recoveryError() ?? 'Reset links work once and expire after an hour.' }}</p>
            </div>
            <a routerLink="/forgot-password" class="submit submit-link">Send a new link</a>
            <p class="foot">Remembered it?<a routerLink="/login">Sign in</a></p>
          }
        </div>
      </section>
    </div>
  `,
})
export class ResetPasswordPage {
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  protected readonly showPw = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly submitted = signal(false);
  protected readonly busy = signal(false);

  protected readonly form = inject(FormBuilder).nonNullable.group(
    { password: ['', [Validators.required, Validators.minLength(8)]], confirm: [''] },
    { validators: sameAs },
  );

  protected bad(): boolean {
    const c = this.form.controls.password;
    return c.invalid && (c.touched || this.submitted());
  }

  protected mismatch(): boolean {
    return !!this.form.errors?.['mismatch'] && (this.form.controls.confirm.touched || this.submitted());
  }

  protected async submit(): Promise<void> {
    this.submitted.set(true);
    this.error.set(null);
    if (this.form.invalid || this.busy()) return;
    this.busy.set(true);
    try {
      await this.auth.resetPassword(this.form.getRawValue().password);
      this.toast.show('Password changed. Use it the next time you sign in.', 'success');
      this.router.navigateByUrl(this.auth.homeFor());
    } catch (e) {
      this.error.set((e as Error).message);
    } finally {
      this.busy.set(false);
    }
  }
}
