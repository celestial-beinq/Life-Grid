import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { LogoComponent } from '../../shared/logo';
import { PhotoComponent } from '../home/photo';
import { ToastService } from '../../core/services/toast.service';

type Field = 'first_name' | 'last_name' | 'email' | 'phone_number' | 'password';

/** Pattern 3 — Form (auth). Patients self-register; staff are created by admins. */
@Component({
  selector: 'app-register',
  imports: [ReactiveFormsModule, RouterLink, LogoComponent, PhotoComponent],
  templateUrl: './register.html',
  styleUrl: './auth.css',
})
export class RegisterPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  protected readonly showPw = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly submitted = signal(false);

  /** Prefill from the quick-booking strip on the home page. */
  private readonly prefill = inject(ActivatedRoute).snapshot.queryParamMap;

  protected readonly form = inject(FormBuilder).nonNullable.group({
    first_name: [this.prefill.get('first') ?? '', [Validators.required, Validators.maxLength(100)]],
    last_name: [this.prefill.get('last') ?? '', [Validators.required, Validators.maxLength(100)]],
    email: ['', [Validators.required, Validators.email]],
    phone_number: [this.prefill.get('phone') ?? '', [Validators.required, Validators.pattern(/^\+?[0-9\s-]{10,16}$/)]],
    password: ['', [Validators.required, Validators.minLength(8)]],
  });

  protected readonly messages: Record<Field, string> = {
    first_name: 'Enter your first name.',
    last_name: 'Enter your last name.',
    email: 'Enter an email address like name@example.com.',
    phone_number: 'Enter a phone number like +234 803 123 4567. We send queue alerts here by SMS.',
    password: 'Use at least 8 characters.',
  };

  protected showError(name: Field): boolean {
    const c = this.form.controls[name];
    return c.invalid && (c.touched || this.submitted());
  }

  protected submit(): void {
    this.submitted.set(true);
    this.error.set(null);
    if (this.form.invalid) return;
    try {
      const p = this.auth.register(this.form.getRawValue());
      this.toast.show(`Welcome, ${p.first_name}. Your account is ready.`, 'success');
      this.router.navigateByUrl('/patient');
    } catch (e) {
      this.error.set((e as Error).message);
    }
  }
}
