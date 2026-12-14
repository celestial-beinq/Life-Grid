import { Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { LocationService } from '../../core/services/location.service';
import { LogoComponent } from '../../shared/logo';

/** Shared Carely-styled curved pink CTA band + 4-column Life-Grid footer. */
@Component({
  selector: 'app-footer',
  imports: [RouterLink, LogoComponent],
  template: `
    @if (showBanner()) {
      <section class="cta-wrap" aria-labelledby="cta-heading">
        <div class="cta-arch">
          <div class="wrap cta-inner">
            <span class="carely-pill">24/7 Care Network</span>
            <h2 id="cta-heading">Skip the waiting room in {{ loc.city() }}</h2>
            <p class="cta-sub">
              Book an outpatient clinic slot, track your live queue token from your phone, or alert the nearest hospital with a free emergency bed.
            </p>

            <div class="cta-actions">
              <a [routerLink]="auth.user() ? '/patient/book' : '/register'" class="pill pill-dark pill-lg">
                <i class="bi bi-calendar-plus" aria-hidden="true"></i> Book an appointment
              </a>
              <a routerLink="/patient/emergency" class="pill pill-white pill-lg">
                <i class="bi bi-heart-pulse" aria-hidden="true"></i> Emergency help (112)
              </a>
            </div>

            <p class="cta-note">
              <i class="bi bi-shield-check" aria-hidden="true"></i>
              Free for patients · Real-time capacity across Lagos, Abuja &amp; Port Harcourt
            </p>
          </div>
        </div>
      </section>
    }

    <footer class="foot">
      <div class="wrap foot-grid">
        <div class="foot-brand">
          <a routerLink="/" class="foot-logo" aria-label="Life-Grid home">
            <app-logo [onDark]="true" />
          </a>
          <p>
            Outpatient clinic bookings, live queue tracking, and bed-verified emergency referrals for {{ loc.city() }}.
          </p>
          <p class="foot-service">
            <i class="bi bi-check-circle-fill" aria-hidden="true"></i>
            <span>{{ loc.city() }} · 24/7 emergency triage</span>
          </p>
          <div class="foot-locs" role="group" aria-label="Switch city">
            <span class="foot-locs-lbl">Location:</span>
            @for (opt of loc.options; track opt.city) {
              <button type="button" [attr.aria-pressed]="loc.city() === opt.city" (click)="loc.setCity(opt.city)">
                {{ opt.city }}
              </button>
            }
          </div>
        </div>

        <div>
          <h3>Services</h3>
          <ul>
            <li><a routerLink="/hospitals">Registered hospitals</a></li>
            <li><a routerLink="/doctors">Clinic doctors</a></li>
            <li><a routerLink="/" fragment="departments">Departments A–Z</a></li>
            <li><a routerLink="/" fragment="how">How booking works</a></li>
            <li><a routerLink="/" fragment="faq">Common questions</a></li>
          </ul>
        </div>

        <div>
          <h3>Patients</h3>
          <ul>
            @if (auth.user(); as u) {
              <li><a [routerLink]="auth.homeFor(u)">My dashboard</a></li>
              <li><a routerLink="/patient/book">Book an appointment</a></li>
            } @else {
              <li><a routerLink="/register">Book an appointment</a></li>
              <li><a routerLink="/login">Check your queue</a></li>
            }
            <li><a routerLink="/patient/emergency">Emergency help</a></li>
          </ul>
        </div>

        <div>
          <h3>Hospitals</h3>
          <ul>
            <li><a routerLink="/" fragment="staff">For hospital staff</a></li>
            <li><a routerLink="/login">Staff sign in</a></li>
            <li><a routerLink="/hospitals">Hospital directory</a></li>
            <li><a routerLink="/display/h-rivers-crest">Waiting room screen</a></li>
          </ul>
        </div>

        <div>
          <h3>Contact</h3>
          <ul>
            <li>
              <a href="mailto:hello@lifegrid.ng" class="foot-ico">
                <i class="bi bi-envelope" aria-hidden="true"></i>
                <span>hello&#64;lifegrid.ng</span>
              </a>
            </li>
            <li>
              <a href="tel:112" class="foot-ico foot-emg">
                <i class="bi bi-telephone-fill" aria-hidden="true"></i>
                <span>Emergency: 112</span>
              </a>
            </li>
            <li class="foot-meta">
              <i class="bi bi-geo-alt" aria-hidden="true"></i>
              <span>{{ loc.meta().addressLabel }}</span>
            </li>
            <li class="foot-meta">
              <i class="bi bi-clock" aria-hidden="true"></i>
              <span>Emergency triage: 24/7</span>
            </li>
          </ul>
        </div>
      </div>

      <div class="wrap foot-bottom">
        <span>© {{ year }} Life-Grid. All rights reserved.</span>
        <span class="foot-note">
          <i class="bi bi-shield-exclamation" aria-hidden="true"></i>
          Not a substitute for ambulance dispatch. For life-threatening emergencies, call <a href="tel:112">112</a>.
        </span>
      </div>
    </footer>
  `,
  styles: `
    .wrap { max-width: 1240px; margin: 0 auto; padding: 0 1.5rem; }

    .cta-wrap { background: transparent; padding-top: 3rem; overflow: hidden; }
    .cta-arch {
      background: linear-gradient(180deg, #fa9cff 0%, #f486fb 100%);
      border-top-left-radius: 50% 60px;
      border-top-right-radius: 50% 60px;
      padding: 4.5rem 0 4rem;
      text-align: center;
      color: var(--ink);
    }
    .cta-inner { display: flex; flex-direction: column; align-items: center; }
    .cta-inner h2 {
      font-size: clamp(1.85rem, 4vw, 2.95rem);
      font-weight: 600;
      margin: 1.15rem 0 0.7rem;
      color: var(--ink);
      letter-spacing: -0.005em;
    }
    .cta-sub {
      color: rgba(20, 20, 22, 0.8);
      font-size: 1.04rem;
      max-width: 38rem;
      margin: 0 0 2rem;
    }
    .cta-actions {
      display: flex;
      justify-content: center;
      flex-wrap: wrap;
      gap: 0.75rem;
    }
    .cta-note {
      margin: 1.35rem 0 0;
      font-size: 0.875rem;
      color: rgba(20, 20, 22, 0.82);
      display: inline-flex;
      align-items: center;
      gap: 0.45rem;
      flex-wrap: wrap;
      justify-content: center;
    }

    .foot { background: var(--surface-ink); color: var(--ink-on-dark); padding: 4.25rem 0 2.25rem; }
    .foot-grid {
      display: grid;
      grid-template-columns: 1.6fr repeat(3, minmax(0, 0.9fr)) minmax(0, 1.15fr);
      gap: 2.25rem;
    }
    .foot-logo { display: inline-flex; text-decoration: none; }
    .foot-brand p {
      color: var(--ink-on-dark-2);
      line-height: 1.6;
      margin: 1rem 0 0;
      max-width: 32ch;
      font-size: 0.9375rem;
    }
    .foot-service {
      display: inline-flex; align-items: center; gap: 0.5rem;
      margin-top: 1.125rem !important; max-width: none !important;
      padding: 0.375rem 0.85rem; border-radius: 999px; font-size: 0.8125rem; font-weight: 500;
      color: #fff !important; background: rgba(255, 255, 255, 0.08);
      border: 1px solid rgba(255, 255, 255, 0.14);
    }
    .foot-service i { color: var(--pink); }
    .foot-locs { display: flex; align-items: center; flex-wrap: wrap; gap: 0.4rem; margin-top: 1rem; }
    .foot-locs-lbl { font-size: 0.8125rem; color: var(--ink-on-dark-2); margin-right: 0.25rem; }
    .foot-locs button {
      border: 1px solid rgba(255, 255, 255, 0.18); background: transparent; color: var(--ink-on-dark-2);
      font-size: 0.8125rem; font-weight: 500; padding: 0.3rem 0.75rem; border-radius: 999px; cursor: pointer;
    }
    .foot-locs button:hover:not([aria-pressed='true']) { color: #fff; border-color: rgba(255, 255, 255, 0.45); }
    .foot-locs button[aria-pressed='true'] { background: var(--pink); border-color: var(--pink); color: var(--ink); font-weight: 600; }

    .foot h3 { color: #fff; font-size: 0.9375rem; font-weight: 600; margin: 0.25rem 0 1rem; }
    .foot ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 0.65rem; }
    .foot ul a { color: var(--ink-on-dark-2); text-decoration: none; font-size: 0.92rem; }
    .foot ul a:hover { color: var(--pink); }
    .foot-ico, .foot-meta { display: inline-flex; align-items: center; gap: 0.5rem; font-size: 0.92rem; }
    .foot-meta { color: var(--ink-on-dark-2); }
    .foot-ico i, .foot-meta i { color: var(--pink); font-size: 0.95rem; flex: none; }
    .foot-emg { color: #fda4af !important; font-weight: 600; }
    .foot-emg i { color: #fda4af; }
    .foot-bottom {
      display: flex; justify-content: space-between; align-items: center; gap: 1rem 2rem; flex-wrap: wrap;
      margin-top: 3rem; padding-top: 1.5rem; border-top: 1px solid rgba(255, 255, 255, 0.12);
      font-size: 0.875rem; color: var(--ink-on-dark-2);
    }
    .foot-note { display: inline-flex; align-items: center; gap: 0.5rem; flex-wrap: wrap; }
    .foot-note i { color: var(--pink); }
    .foot-note a { color: #fff; font-weight: 600; text-decoration: underline; text-underline-offset: 3px; }
    .foot-note a:hover { color: var(--pink); }

    @media (max-width: 1099.98px) {
      .foot-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 2rem; }
      .foot-brand { grid-column: 1 / -1; }
    }
    @media (max-width: 575.98px) {
      .wrap { padding: 0 1rem; }
      .cta-arch { border-top-left-radius: 50% 30px; border-top-right-radius: 50% 30px; padding: 3.25rem 0 2.75rem; }
      .cta-actions { width: 100%; flex-direction: column; }
      .cta-actions .pill { width: 100%; }
      .foot { padding: 3rem 0 1.75rem; }
      .foot-grid { grid-template-columns: 1fr; gap: 1.75rem; }
    }
  `,
})
export class FooterComponent {
  readonly showBanner = input(true);
  protected readonly auth = inject(AuthService);
  protected readonly loc = inject(LocationService);
  protected readonly year = new Date().getFullYear();
}
