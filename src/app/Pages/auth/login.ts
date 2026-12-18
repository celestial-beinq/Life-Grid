import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { Profile } from '../../core/models';
import { AuthBrandComponent } from './auth-brand';
import { SosFabComponent } from '../../shared/sos-fab';
import { SosService } from '../../shared/sos';

/** Pattern 3 — Form (auth). */
@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule, RouterLink, AuthBrandComponent, SosFabComponent],
  templateUrl: './login.html',
  styleUrl: './auth.css',
})
export class LoginPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  protected readonly sos = inject(SosService);
  protected readonly showPw = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly submitted = signal(false);

  protected readonly form = inject(FormBuilder).nonNullable.group({
    identifier: ['', [Validators.required]],
    password: ['', [Validators.required]],
    remember: [true],
  });

  protected readonly demos = [
    { email: 'patient@lifegrid.ng', label: 'Patient', icon: 'bi-person' },
    { email: 'doctor@lifegrid.ng', label: 'Doctor', icon: 'bi-clipboard2-pulse' },
    { email: 'triage@lifegrid.ng', label: 'Hospital admin', icon: 'bi-hospital' },
    { email: 'admin@lifegrid.ng', label: 'System admin', icon: 'bi-shield-lock' },
  ];

  protected bad(name: 'identifier' | 'password'): boolean {
    const c = this.form.controls[name];
    return c.invalid && (c.touched || this.submitted());
  }

  protected submit(): void {
    this.submitted.set(true);
    this.error.set(null);
    if (this.form.invalid) return;
    const { identifier, password, remember } = this.form.getRawValue();
    try {
      this.go(this.auth.signIn(identifier, password, remember));
    } catch (e) {
      this.error.set((e as Error).message);
    }
  }

  protected useDemo(email: string): void {
    try {
      this.go(this.auth.signInAs(email));
    } catch (e) {
      this.error.set((e as Error).message);
    }
  }

  private go(profile: Profile): void {
    const next = this.route.snapshot.queryParamMap.get('next');
    this.router.navigateByUrl(next && next.startsWith('/') && !next.startsWith('//') && !next.includes('\\') ? next : this.auth.homeFor(profile));
  }
}
