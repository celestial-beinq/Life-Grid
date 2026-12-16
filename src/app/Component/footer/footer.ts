import { Component, PLATFORM_ID, computed, inject, input } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { LocationService } from '../../core/services/location.service';
import { HospitalService } from '../../core/services/hospital.service';
import { LogoComponent } from '../../shared/logo';

/**
 * Shared public footer: an optional closing call to action, a live capacity
 * line for the chosen city, link columns and a legal line.
 */
@Component({
  selector: 'app-footer',
  imports: [RouterLink, LogoComponent],
  template: `
    <footer class="foot">
      @if (showBanner()) {
        <section class="close" aria-labelledby="foot-cta">
          <div class="wrap close-row">
            <h2 id="foot-cta">Your next hospital visit can start on your phone.</h2>
            <div class="close-actions">
              <a class="btn btn-dark btn-lg" [routerLink]="auth.user() ? '/patient/book' : '/register'">Book a visit</a>
              <a class="btn btn-lg call" href="tel:112"><i class="bi bi-telephone-fill" aria-hidden="true"></i> Emergency: call 112</a>
            </div>
          </div>
        </section>
      }

      <div class="wrap">
        <div class="live" role="status">
          <span class="live-dot" aria-hidden="true"></span>
          <span>Right now in {{ loc.city() }}:</span>
          <span><strong class="tabular">{{ stats().hospitals }}</strong> {{ stats().hospitals === 1 ? 'hospital' : 'hospitals' }},</span>
          <span><strong class="tabular">{{ stats().beds }}</strong> emergency beds free</span>
          @if (stats().paused) {
            <span class="live-paused">({{ stats().paused }} not taking emergencies)</span>
          }
          <a routerLink="/queue" class="live-link">See the live board</a>
        </div>

        <div class="grid">
          <div class="brand">
            <a routerLink="/" class="brand-logo" aria-label="Life-Grid home"><app-logo [onDark]="true" /></a>
            <p>Clinic bookings, live queues and emergency referrals to hospitals with free beds.</p>
            <div class="seg" role="group" aria-label="Choose your city">
              @for (opt of loc.options; track opt.city) {
                <button type="button" [attr.aria-pressed]="loc.city() === opt.city" (click)="loc.setCity(opt.city)">{{ opt.city }}</button>
              }
            </div>
          </div>

          <nav class="col" aria-labelledby="f-services">
            <h3 id="f-services">Find care</h3>
            <ul>
              <li><a routerLink="/hospitals">Hospitals</a></li>
              <li><a routerLink="/doctors">Doctors</a></li>
              <li><a routerLink="/queue">Live queue</a></li>
              <li><a routerLink="/" fragment="how">How booking works</a></li>
              <li><a routerLink="/" fragment="faq">Questions</a></li>
            </ul>
          </nav>

          <nav class="col" aria-labelledby="f-patients">
            <h3 id="f-patients">Patients</h3>
            <ul>
              @if (auth.user(); as u) {
                <li><a [routerLink]="auth.homeFor(u)">My dashboard</a></li>
                <li><a routerLink="/patient/book">Book an appointment</a></li>
              } @else {
                <li><a routerLink="/register">Create an account</a></li>
                <li><a routerLink="/login">Check your queue</a></li>
              }
              <li><a routerLink="/patient/emergency" class="link-emg">Emergency help</a></li>
            </ul>
          </nav>

          <nav class="col" aria-labelledby="f-hospitals">
            <h3 id="f-hospitals">Hospitals</h3>
            <ul>
              <li><a routerLink="/login">Staff sign in</a></li>
              <li><a routerLink="/hospitals">Hospital directory</a></li>
              <li><a routerLink="/display/h-rivers-crest">Waiting room screen</a></li>
            </ul>
          </nav>

          <div class="col">
            <h3>Contact</h3>
            <ul>
              <li><a href="mailto:hello@lifegrid.ng">hello&#64;lifegrid.ng</a></li>
              <li class="muted">{{ loc.meta().addressLabel }}</li>
              <li class="muted">Triage desks open 24/7</li>
            </ul>
          </div>
        </div>

        <div class="legal">
          <span>&copy; {{ year }} Life-Grid. A final-year project; not a substitute for emergency services.</span>
          <button type="button" class="btn btn-on-dark btn-sm top" (click)="toTop()">Back to top <i class="bi bi-arrow-up" aria-hidden="true"></i></button>
        </div>
      </div>
    </footer>
  `,
  styles: `
    :host { display: block; }
    .foot { background: var(--bottle); color: var(--on-dark-2); margin-top: 4rem; --live: var(--mint); }
    .wrap { max-width: 1240px; margin: 0 auto; padding: 0 1.5rem; }
    .foot a:focus-visible, .foot button:focus-visible { outline-color: var(--amber-sign); }

    .close { background: var(--amber-sign); color: var(--bottle); }
    .close-row { display: flex; align-items: center; justify-content: space-between; gap: 1.5rem; flex-wrap: wrap; padding-top: 2.75rem; padding-bottom: 2.75rem; }
    .close h2 { margin: 0; font-size: clamp(1.8rem, 3.6vw, 2.8rem); font-weight: 900; letter-spacing: -0.03em; line-height: 0.98; max-width: 18ch; color: var(--bottle); }
    .close-actions { display: flex; gap: 0.6rem; flex-wrap: wrap; }
    .close .call { border: 1.5px solid var(--bottle); color: var(--bottle); background: transparent; font-weight: 700; }
    .close .call:hover { background: var(--bottle); color: var(--amber-sign); }
    .close a:focus-visible { outline-color: var(--bottle); }

    .live { display: flex; align-items: center; flex-wrap: wrap; gap: 0.35rem 0.5rem; padding: 1.25rem 0; border-bottom: 1px dashed var(--bottle-line); font-size: 0.95rem; }
    .live strong { color: var(--amber-sign); font-family: var(--font-display); font-weight: 800; font-size: 1.1rem; }
    .live .live-dot { margin-right: 0.3rem; }
    .live-paused { color: var(--on-dark-3); }
    .live-link { margin-left: auto; font-weight: 700; color: var(--amber-sign); }
    .live-link:hover { color: #fff; }

    .grid { display: grid; grid-template-columns: 1.6fr repeat(4, minmax(0, 1fr)); gap: 2rem; padding: 2.75rem 0; }
    .brand-logo { display: inline-flex; text-decoration: none; }
    .brand p { color: var(--on-dark-3); margin: 0.9rem 0 1.1rem; max-width: 32ch; font-size: 0.95rem; }
    .brand .seg { background: var(--bottle-2); }
    .brand .seg button { color: var(--on-dark-2); }
    .brand .seg button:hover:not([aria-pressed='true']) { color: #fff; }
    .brand .seg button[aria-pressed='true'] { background: var(--amber-sign); color: var(--bottle); }
    .col h3 { font-size: 1rem; font-weight: 800; margin: 0.3rem 0 0.9rem; letter-spacing: 0; color: var(--on-dark); }
    .col ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 0.55rem; }
    .col a { text-decoration: none; color: var(--on-dark-2); font-size: 0.95rem; }
    .col a:hover { color: var(--amber-sign); text-decoration: underline; }
    .col .link-emg { color: var(--alarm); font-weight: 700; }
    .col .muted { color: var(--on-dark-3); font-size: 0.9rem; }

    .legal { display: flex; align-items: center; gap: 0.75rem 1.5rem; flex-wrap: wrap; padding: 1.1rem 0 1.5rem; border-top: 1px solid var(--bottle-3); font-size: var(--text-meta); color: var(--on-dark-3); }
    .top { margin-left: auto; }

    @media (max-width: 991.98px) {
      .grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .brand { grid-column: 1 / -1; }
    }
    @media (max-width: 575.98px) {
      .wrap { padding: 0 1rem; }
      .close-actions, .close-actions .btn { width: 100%; }
      .live-link { margin-left: 0; width: 100%; }
    }
  `,
})
export class FooterComponent {
  readonly showBanner = input(true);
  protected readonly auth = inject(AuthService);
  protected readonly loc = inject(LocationService);
  private readonly hs = inject(HospitalService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  protected readonly year = new Date().getFullYear();

  /** Live capacity for the chosen city, from the same data the triage desks update. */
  protected readonly stats = computed(() => {
    const list = this.hs.inCity(this.loc.city());
    return {
      hospitals: list.length,
      beds: list.filter((h) => h.is_intake_active).reduce((s, h) => s + h.beds_available, 0),
      paused: list.filter((h) => !h.is_intake_active).length,
    };
  });

  protected toTop(): void {
    if (!this.browser) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
  }
}
