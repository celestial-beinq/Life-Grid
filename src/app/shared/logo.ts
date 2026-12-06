import { Component, input } from '@angular/core';

/** Carely-inspired heart-cross wordmark for Life-Grid. */
@Component({
  selector: 'app-logo',
  template: `
    <span class="logo" [class.logo-dark]="onDark()">
      <span class="badge-mark" aria-hidden="true">
        <svg width="24" height="24" viewBox="0 0 28 28" fill="none">
          <path
            d="M14 25.2C13.5 25.2 13.05 25.02 12.7 24.68C9.95 22.05 4 16.32 4 10.75C4 7.05 6.85 4.2 10.45 4.2C12.1 4.2 13.3 4.88 14 5.7C14.7 4.88 15.9 4.2 17.55 4.2C21.15 4.2 24 7.05 24 10.75C24 16.32 18.05 22.05 15.3 24.68C14.95 25.02 14.5 25.2 14 25.2Z"
            fill="currentColor"
          />
          <rect x="12.75" y="9.2" width="2.5" height="8.6" rx="1.25" class="cross-cut" />
          <rect x="9.7" y="12.25" width="8.6" height="2.5" rx="1.25" class="cross-cut" />
        </svg>
      </span>
      <span class="logo-word">Life-Grid</span>
    </span>
  `,
  styles: `
    .logo { display: inline-flex; align-items: center; gap: 0.55rem; color: var(--ink); }
    .badge-mark {
      width: 34px; height: 34px; border-radius: 10px;
      display: grid; place-items: center;
      color: var(--ink);
    }
    .cross-cut { fill: #ffffff; }
    .logo-dark { color: #ffffff; }
    .logo-dark .badge-mark { color: #ffffff; }
    .logo-dark .cross-cut { fill: #141416; }
    .logo-word {
      font-weight: 700;
      font-size: 1.25rem;
      letter-spacing: -0.035em;
      line-height: 1;
    }
  `,
})
export class LogoComponent {
  readonly onDark = input(false);
}
