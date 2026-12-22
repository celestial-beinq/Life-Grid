import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { AuthBrandComponent } from './auth-brand';

/** Pattern 3 — Form (auth): asks for a reset link by email. */
@Component({
  selector: 'app-forgot-password',
  imports: [ReactiveFormsModule, RouterLink, AuthBrandComponent],
  styleUrl: './auth.css',
  template: `
    <div class="frame">
      <app-auth-brand
        heading="Back to your visits in a minute."
        sub="We’ll email you a link to choose a new password. Your appointments and history stay as they are."
        caption="Patients & caregivers"
        captionSub="Reset by email" />

      <section class="form-side">
        <a routerLink="/login" class="back"><i class="bi bi-arrow-left" aria-hidden="true"></i> Back to sign in</a>

        <div class="form-wrap">
          <div class="head">
            <h1>Reset your password</h1>
            <p>Enter the email address on your Life-Grid account, even if you usually sign in with your phone number.</p>
          </div>

          @if (sentTo(); as email) {
            <div class="sent-box" role="status">
              <i class="bi bi-envelope-check" aria-hidden="true"></i>
              <div>
                <p>If an account uses <strong>{{ email }}</strong>, a reset link is on its way.</p>
                <p>Open it on this device within an hour. Check your spam folder if it hasn’t arrived in a few minutes.</p>
              </div>
            </div>
            <button type="button" class="submit" (click)="sentTo.set(null)">Use a different email</button>
          } @else {
            @if (error(); as msg) {
              <div class="alert-box" role="alert"><i class="bi bi-exclamation-circle" aria-hidden="true"></i><span>{{ msg }}</span></div>
            }

            <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
              <div class="field">
                <label for="fp-email">Email address</label>
                <div class="input-ico">
                  <i class="bi bi-envelope" aria-hidden="true"></i>
                  <input id="fp-email" type="email" formControlName="email" autocomplete="email" maxlength="254" placeholder="you@example.com"
                         [class.bad]="bad()" aria-describedby="fp-err" (input)="error.set(null)" />
                </div>
                @if (bad()) { <p class="err" id="fp-err">Enter a valid email address.</p> }
              </div>

              <button type="submit" class="submit" [disabled]="busy()">{{ busy() ? 'Sending…' : 'Send reset link' }}</button>
            </form>
          }

          <p class="foot">Doctor or hospital staff?<span class="ms-1">Ask your Life-Grid administrator to reset it for you.</span></p>
        </div>
      </section>
    </div>
  `,
})
export class ForgotPasswordPage {
  private readonly auth = inject(AuthService);

  protected readonly error = signal<string | null>(this.auth.recoveryError());
  protected readonly submitted = signal(false);
  protected readonly busy = signal(false);
  protected readonly sentTo = signal<string | null>(null);

  protected readonly form = inject(FormBuilder).nonNullable.group({
    // Pre-filled when coming from the sign-in page with an email typed in.
    email: [inject(ActivatedRoute).snapshot.queryParamMap.get('email') ?? '', [Validators.required, Validators.email]],
  });

  protected bad(): boolean {
    const c = this.form.controls.email;
    return c.invalid && (c.touched || this.submitted());
  }

  protected async submit(): Promise<void> {
    this.submitted.set(true);
    this.error.set(null);
    if (this.form.invalid || this.busy()) return;
    this.busy.set(true);
    try {
      const email = this.form.getRawValue().email.trim().toLowerCase();
      await this.auth.requestPasswordReset(email);
      this.sentTo.set(email);
    } catch (e) {
      this.error.set((e as Error).message);
    } finally {
      this.busy.set(false);
    }
  }
}
