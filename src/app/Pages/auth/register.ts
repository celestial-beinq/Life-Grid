import { Component, inject, signal } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService, LIMITS } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { LocationService } from '../../core/services/location.service';
import { AuthBrandComponent } from './auth-brand';

type Field = 'full_name' | 'phone_number' | 'email' | 'password' | 'confirm' | 'agree';

const matchPassword = (g: AbstractControl): ValidationErrors | null =>
  g.get('password')?.value === g.get('confirm')?.value ? null : { mismatch: true };

/** Pattern 3 — Form (auth), two steps. Patients self-register; staff are created by admins. */
@Component({
  selector: 'app-register',
  imports: [ReactiveFormsModule, RouterLink, AuthBrandComponent],
  templateUrl: './register.html',
  styleUrl: './auth.css',
})
export class RegisterPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly prefill = inject(ActivatedRoute).snapshot.queryParamMap;
  protected readonly loc = inject(LocationService);

  protected readonly step = signal<1 | 2>(1);
  protected readonly type = signal<'self' | 'caregiver'>('self');
  protected readonly showPw = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly tried = signal({ 1: false, 2: false });

  private readonly fb = inject(FormBuilder).nonNullable;
  protected readonly details = this.fb.group({
    full_name: [[this.prefill.get('first'), this.prefill.get('last')].filter(Boolean).join(' '), [Validators.required, Validators.pattern(/\S+\s+\S+/), Validators.maxLength(LIMITS.name * 2)]],
    phone_number: [this.prefill.get('phone') ?? '', [Validators.required, Validators.pattern(/^\+?[0-9\s-]{10,16}$/)]],
    email: ['', [Validators.required, Validators.email, Validators.maxLength(LIMITS.email)]],
  });
  protected readonly security = this.fb.group(
    {
      password: ['', [Validators.required, Validators.minLength(8), Validators.maxLength(LIMITS.password)]],
      confirm: ['', Validators.required],
      agree: [false, Validators.requiredTrue],
    },
    { validators: matchPassword },
  );

  protected readonly messages: Record<Field, string> = {
    full_name: 'Enter your first and last name.',
    phone_number: 'Enter a phone number like 0803 123 4567.',
    email: 'Enter an email address like name@example.com.',
    password: `Use between 8 and ${LIMITS.password} characters.`,
    confirm: 'The two passwords don’t match.',
    agree: 'Tick this to continue.',
  };

  protected bad(name: Field): boolean {
    const inDetails = name in this.details.controls;
    const c = inDetails ? this.details.get(name)! : this.security.get(name)!;
    const tried = this.tried()[inDetails ? 1 : 2];
    if (name === 'confirm') return (c.touched || tried) && (c.invalid || this.security.hasError('mismatch'));
    return c.invalid && (c.touched || tried);
  }

  protected next(): void {
    this.tried.update((t) => ({ ...t, 1: true }));
    if (this.details.invalid) return;
    this.step.set(2);
  }

  protected async submit(): Promise<void> {
    this.tried.update((t) => ({ ...t, 2: true }));
    this.error.set(null);
    if (this.security.invalid) return;
    const d = this.details.getRawValue();
    const [first, ...rest] = d.full_name.trim().split(/\s+/);
    try {
      const p = await this.auth.register({
        first_name: first,
        last_name: rest.join(' '),
        email: d.email,
        phone_number: d.phone_number,
        password: this.security.getRawValue().password,
        account_type: this.type(),
      });
      if (!p) {
        this.toast.show('Account created. Open the link we emailed you to confirm it, then sign in.', 'success');
        this.router.navigateByUrl('/login');
        return;
      }
      this.toast.show(`Welcome, ${p.first_name}. Your account is ready.`, 'success');
      this.router.navigateByUrl('/patient');
    } catch (e) {
      this.error.set((e as Error).message);
      this.step.set(1);
    }
  }
}
