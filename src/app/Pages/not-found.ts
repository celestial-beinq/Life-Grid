import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../core/services/auth.service';
import { LogoComponent } from '../shared/logo';

@Component({
  selector: 'app-not-found',
  imports: [RouterLink, LogoComponent],
  template: `
    <div class="nf">
      <a routerLink="/" aria-label="Life-Grid home"><app-logo /></a>
      <div class="nf-body">
        <span class="carely-pill mb-3">404 · Page Not Found</span>
        <h1>This page doesn’t exist</h1>
        <p>The link may be old, or the address was typed wrong.</p>
        <a class="pill pill-dark pill-lg" [routerLink]="auth.isSignedIn() ? auth.homeFor() : '/'">
          {{ auth.isSignedIn() ? 'Go to my dashboard' : 'Go to the home page' }}
        </a>
      </div>
    </div>
  `,
  styles: `
    .nf { min-height: 100dvh; padding: 1.5rem 2rem; display: flex; flex-direction: column; background: var(--canvas); }
    .nf a:first-child { text-decoration: none; }
    .nf-body { margin: auto; text-align: center; padding-bottom: 10vh; max-width: 30rem; }
    .nf-body h1 { margin: 0.75rem 0 0.5rem; }
    .nf-body p { margin: 0 auto 1.75rem; color: var(--ink-2); }
  `,
})
export class NotFoundPage {
  protected readonly auth = inject(AuthService);
}
