import { Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LocationService } from '../../core/services/location.service';
import { Flap } from '../../shared/flap';
import { LogoComponent } from '../../shared/logo';

/** Brand panel on the sign-in and register screens, with a live-queue preview built in code. */
@Component({
  selector: 'app-auth-brand',
  imports: [RouterLink, LogoComponent, Flap],
  template: `
    <aside class="brand">
      <a routerLink="/" class="brand-logo" aria-label="Life-Grid home"><app-logo [onDark]="true" /></a>
      <div class="brand-copy">
        <h2>{{ heading() }}</h2>
        <p>{{ sub() }}</p>
      </div>
      <div class="preview" aria-hidden="true">
        <div class="pv-card">
          <div class="pv-top"><span>Your token at a hospital in {{ loc.city() }}</span><span class="pv-live"><span class="live-dot"></span> Live</span></div>
          <p class="pv-code"><app-flap code="REG-014" size="2rem" /></p>
          <p class="pv-pos">2 ahead of you, about 14 min</p>
          <div class="pv-line"><span class="done"></span><span class="done"></span><span></span><span></span><span class="me"></span></div>
        </div>
        <p class="pv-row"><strong>REG-012</strong> called to room 3 <small>just now</small></p>
        <p class="preview-cap"><strong>{{ caption() }}</strong> {{ captionSub() }}</p>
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
