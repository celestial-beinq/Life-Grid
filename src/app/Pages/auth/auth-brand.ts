import { Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LocationService } from '../../core/services/location.service';
import { LogoComponent } from '../../shared/logo';

/** Dark brand panel on the sign-in and register screens, with a live-queue preview built in code. */
@Component({
  selector: 'app-auth-brand',
  imports: [RouterLink, LogoComponent],
  template: `
    <aside class="brand">
      <a routerLink="/" class="brand-logo" aria-label="Life-Grid home"><app-logo [onDark]="true" /></a>
      <div class="brand-copy">
        <h2>{{ heading() }}</h2>
        <p>{{ sub() }}</p>
      </div>
      <div class="preview" aria-hidden="true">
        <span class="preview-badge"><i class="bi bi-geo-alt"></i> Serving {{ loc.city() }}</span>
        <div class="pv-card">
          <div class="pv-card-top"><span>Your token</span><span class="pv-live">Live</span></div>
          <p class="pv-code">REG-014</p>
          <div class="pv-line"><span></span><span></span><span></span><span class="me"></span></div>
        </div>
        <div class="pv-row"><i class="bi bi-megaphone"></i><span>REG-012 called to room 3</span><small>just now</small></div>
        <div class="preview-cap">
          <strong>{{ caption() }}</strong>
          <span>{{ captionSub() }}</span>
        </div>
      </div>
    </aside>
  `,
  styleUrl: './auth.css',
  host: { style: 'display: contents' },
})
export class AuthBrandComponent {
  protected readonly loc = inject(LocationService);
  readonly heading = input.required<string>();
  readonly sub = input.required<string>();
  readonly caption = input.required<string>();
  readonly captionSub = input.required<string>();
}
