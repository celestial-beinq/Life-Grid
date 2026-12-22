import { Component, inject, signal } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { AuthBrandComponent } from './auth-brand';

function sameAs(c: AbstractControl): ValidationErrors | null {
  return c.get('password')?.value === c.get('confirm')?.value ? null : { mismatch: true };
}

/**
 * First sign-in for accounts an admin created: the temporary password is
 * replaced before any other page opens.
 */
@Component({
  selector: 'app-set-password',
  imports: [ReactiveFormsModule, AuthBrandComponent],
  styleUrl: './auth.css',
  template: `
    <div class="frame">
      <app-auth-brand
        heading="Make this account yours."
        sub="An administrator set up your Life-Grid account. Choose a password only you know."
        caption="Doctors & hospital staff"
        captionSub="Your own password, from today" />

      <section class="form-side">
        <div class="form-wrap">
          <div class="head">
            <h1>Choose your password</h1>
            <p>Signed in as {{ auth.user()?.email }}. Replace the temporary password you were given.</p>
          </div>

          @if (error(); as msg) {
            <div class="alert-box" role="alert"><i class="bi bi-exclamation-circle" aria-hidden="true"></i><span>{{ msg }}</span></div>
          }

          <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
            <div class="field">
              <label for="np">New password</label>
              <div class="input-ico has-toggle">
                <i class="bi bi-lock" aria-hidden="true"></i>
                <input id="np" [type]="showPw() ? 'text' : 'password'" formControlName="password" autocomplete="new-password" maxlength="72"
                       placeholder="At least 8 characters" [class.bad]="bad('password')" aria-describedby="np-err" (input)="error.set(null)" />
                <button type="button" class="toggle" (click)="showPw.set(!showPw())"
                        [attr.aria-label]="showPw() ? 'Hide password' : 'Show password'" [attr.aria-pressed]="showPw()">
                  <i class="bi" [class.bi-eye]="!showPw()" [class.bi-eye-slash]="showPw()" aria-hidden="true"></i>
                </button>
              </div>
              @if (bad('password')) { <p class="err" id="np-err">Use at least 8 characters.</p> }
            </div>

            <div class="field">
              <label for="cp">Type it again</label>
              <div class="input-ico">
                <i class="bi bi-lock" aria-hidden="true"></i>
                <input id="cp" [type]="showPw() ? 'text' : 'password'" formControlName="confirm" autocomplete="new-password" maxlength="72"
                       [class.bad]="mismatch()" aria-describedby="cp-err" (input)="error.set(null)" />
              </div>
              @if (mismatch()) { <p class="err" id="cp-err">The two passwords don’t match.</p> }
            </div>

            <button type="submit" class="submit" [disabled]="busy()">{{ busy() ? 'Saving…' : 'Save password' }}</button>
          </form>

          <p class="foot">Not you?<a href="/" (click)="$event.preventDefault(); auth.signOut()">Sign out</a></p>
        </div>
      </section>
    </div>
  `,
})
export class SetPasswordPage {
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

  protected bad(name: 'password'): boolean {
    const c = this.form.controls[name];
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
      await this.auth.changePassword(this.form.getRawValue().password);
      this.toast.show('Password saved. Use it the next time you sign in.', 'success');
      this.router.navigateByUrl(this.auth.homeFor());
    } catch (e) {
      this.error.set((e as Error).message);
    } finally {
      this.busy.set(false);
    }
  }
}
