import { Component, input } from '@angular/core';

/** Wordmark: rounded badge holding a 3×3 grid with one filled cell — your place in the line. */
@Component({
  selector: 'app-logo',
  template: `
    <span class="logo" [class.logo-dark]="onDark()">
      <span class="badge-mark" aria-hidden="true">
        <svg width="16" height="16" viewBox="0 0 22 22">
          @for (c of cells; track $index) {
            <rect [attr.x]="c[0] + 0.5" [attr.y]="c[1] + 0.5" width="5.5" height="5.5" rx="1.5"
                  [attr.fill]="$index === 4 ? 'currentColor' : 'none'"
                  [attr.stroke]="$index === 4 ? 'none' : 'currentColor'" stroke-width="1.4" [attr.opacity]="$index === 4 ? 1 : 0.55" />
          }
        </svg>
      </span>
      <span class="logo-word">Life-Grid</span>
    </span>
  `,
  styles: `
    .logo { display: inline-flex; align-items: center; gap: .625rem; color: var(--ink); }
    .badge-mark { width: 36px; height: 36px; border-radius: 10px; display: grid; place-items: center; background: var(--pine); color: #fff; }
    .logo-dark { color: #fff; }
    .logo-dark .badge-mark { background: rgba(255,255,255,.08); border: 1px solid rgba(255,255,255,.16); }
    .logo-word { font-weight: 600; font-size: 1.125rem; letter-spacing: -0.02em; }
  `,
})
export class LogoComponent {
  readonly onDark = input(false);
  protected readonly cells = [0, 8, 16].flatMap((y) => [0, 8, 16].map((x) => [x, y]));
}
