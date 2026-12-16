import { Component, input } from '@angular/core';

/** Life-Grid mark: a medical cross built from five grid cells. */
@Component({
  selector: 'app-logo',
  template: `
    <span class="logo" [class.logo-dark]="onDark()">
      <svg class="lg-mark" width="30" height="30" viewBox="0 0 30 30" aria-hidden="true">
        <rect width="30" height="30" rx="7" class="mark-bg" />
        <rect x="11.5" y="5" width="7" height="6" rx="1.5" class="cell" />
        <rect x="5" y="12" width="6" height="6" rx="1.5" class="cell" />
        <rect x="11.5" y="12" width="7" height="6" rx="1.5" class="cell cell-core" />
        <rect x="19" y="12" width="6" height="6" rx="1.5" class="cell" />
        <rect x="11.5" y="19" width="7" height="6" rx="1.5" class="cell" />
      </svg>
      <span class="logo-word">Life-Grid</span>
    </span>
  `,
  styles: `
    .logo { display: inline-flex; align-items: center; gap: 0.55rem; color: var(--ink); }
    .lg-mark { flex: none; display: block; }
    .mark-bg { fill: var(--teal); }
    .cell { fill: #ffffff; opacity: 0.78; }
    .cell-core { opacity: 1; }
    .logo-dark { color: #ffffff; }
    .logo-dark .mark-bg { fill: #ffffff; }
    .logo-dark .cell { fill: var(--teal); }
    .logo-word { font-weight: 800; font-size: 1.2rem; letter-spacing: -0.02em; line-height: 1; }
  `,
})
export class LogoComponent {
  readonly onDark = input(false);
}
