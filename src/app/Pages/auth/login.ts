import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { LogoComponent } from '../../shared/logo';
import { PhotoComponent } from '../home/photo';

/** Pattern 3 — Form (auth): centred card, no app chrome. */
@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule, RouterLink, LogoComponent, PhotoComponent],
  templateUrl: './login.html',
  styleUrl: './auth.css',
})
export class LoginPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  protected readonly showPw = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly submitted = signal(false);

  protected readonly form = inject(FormBuilder).nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required]],
  });

  protected readonly demos = [
    { email: 'patient@lifegrid.ng', label: 'Patient', sub: 'Ada Okafor', icon: 'bi-person' },
    { email: 'doctor@lifegrid.ng', label: 'Doctor', sub: 'Dr. Tunde Bakare', icon: 'bi-clipboard2-pulse' },
    { email: 'triage@lifegrid.ng', label: 'Hospital admin', sub: 'Triage, Rivers Crest', icon: 'bi-hospital' },
    { email: 'admin@lifegrid.ng', label: 'System admin', sub: 'Platform owner', icon: 'bi-shield-lock' },
  ];

  protected showError(name: 'email' | 'password'): boolean {
    const c = this.form.controls[name];
    return c.invalid && (c.touched || this.submitted());
  }

  protected submit(): void {
    this.submitted.set(true);
    this.error.set(null);
    if (this.form.invalid) return;
    const { email, password } = this.form.getRawValue();
    try {
      this.go(this.auth.signIn(email, password));
    } catch (e) {
      this.error.set((e as Error).message);
    }
  }

  protected useDemo(email: string): void {
    this.go(this.auth.signInAs(email));
  }

  private go(profile: ReturnType<AuthService['signIn']>): void {
    const next = this.route.snapshot.queryParamMap.get('next');
    this.router.navigateByUrl(next && next.startsWith('/') ? next : this.auth.homeFor(profile));
  }
}
