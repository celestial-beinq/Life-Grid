import { Component, input } from '@angular/core';

/** Wordmark: a 3×3 grid with one filled cell — your place in the line. */
@Component({
  selector: 'app-logo',
  template: `
    <span class="logo" [class.logo-dark]="onDark()" [style.--logo-mark]="accent() || null">
      <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
        @for (c of cells; track $index) {
          <rect [attr.x]="c[0] + 0.5" [attr.y]="c[1] + 0.5" width="5.5" height="5.5" rx="1.5"
                [attr.fill]="$index === 4 ? 'var(--logo-mark)' : 'none'"
                [attr.stroke]="$index === 4 ? 'none' : 'var(--logo-line)'" stroke-width="1.25" />
        }
      </svg>
      <span class="logo-word">Life-Grid</span>
    </span>
  `,
  styles: `
    .logo { --logo-mark: var(--pine); --logo-line: rgba(21,48,42,.35); display: inline-flex; align-items: center; gap: .5rem; color: var(--ink); }
    .logo-dark { --logo-mark: #7fd6b5; --logo-line: rgba(230,239,236,.35); color: var(--ink-on-dark); }
    .logo-word { font-weight: 600; font-size: 1.125rem; letter-spacing: -0.01em; }
  `,
})
export class LogoComponent {
  readonly onDark = input(false);
  /** Override the filled cell's colour (e.g. on the marketing site). */
  readonly accent = input('');
  protected readonly cells = [0, 8, 16].flatMap((y) => [0, 8, 16].map((x) => [x, y]));
}
