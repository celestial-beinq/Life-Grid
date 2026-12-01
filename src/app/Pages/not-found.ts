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
        <p class="code nf-code">404</p>
        <h1>This page doesn’t exist</h1>
        <p>The link may be old, or the address was typed wrong.</p>
        <a class="btn btn-primary" [routerLink]="auth.isSignedIn() ? auth.homeFor() : '/'">
          {{ auth.isSignedIn() ? 'Go to my dashboard' : 'Go to the home page' }}
        </a>
      </div>
    </div>
  `,
  styles: `
    .nf { min-height: 100dvh; padding: 1.25rem 1.5rem; display: flex; flex-direction: column; }
    .nf a:first-child { text-decoration: none; }
    .nf-body { margin: auto; text-align: center; padding-bottom: 10vh; }
    .nf-body p { margin-left: auto; margin-right: auto; color: var(--ink-2); }
    .nf-code { font-size: 3rem; color: var(--pine) !important; margin-bottom: .5rem; }
  `,
})
export class NotFoundPage {
  protected readonly auth = inject(AuthService);
}
