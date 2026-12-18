import { Component, PLATFORM_ID, computed, inject, input } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { LocationService } from '../../core/services/location.service';
import { HospitalService } from '../../core/services/hospital.service';
import { LogoComponent } from '../../shared/logo';
import { SosService } from '../../shared/sos';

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
          <div class="close-row">
            <h2 id="foot-cta">Your next hospital visit can start on your phone.</h2>
            <div class="close-actions">
              <a class="btn btn-light btn-lg" [routerLink]="auth.user() ? '/patient/book' : '/register'">Book a visit</a>
              <a class="btn btn-lg call" href="tel:112"><i class="bi bi-telephone-fill" aria-hidden="true"></i> Emergency: call 112</a>
            </div>
          </div>
        </section>
      }

      <div class="wrap"><div class="card">
        <div class="live" role="status">
          <span class="live-dot" aria-hidden="true"></span>
          <span>Right now in {{ loc.city() }}:</span>
          <span><strong class="tabular">{{ stats().hospitals }}</strong> {{ stats().hospitals === 1 ? 'hospital' : 'hospitals' }},</span>
          <span><strong class="tabular">{{ stats().beds }}</strong> emergency beds free</span>
          @if (stats().paused) {
            <span class="live-paused">({{ stats().paused }} not taking emergencies)</span>
          }
          <a routerLink="/queue" class="live-link">See the live queue <i class="bi bi-arrow-right" aria-hidden="true"></i></a>
        </div>

        <div class="grid">
          <div class="brand">
            <a routerLink="/" class="brand-logo" aria-label="Life-Grid home"><app-logo /></a>
            <p>Hospital bookings, live queues and emergency referrals to hospitals with free beds.</p>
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
              <li><button type="button" class="link-emg btn-reset" aria-haspopup="dialog" (click)="sos.open()">Emergency SOS</button></li>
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
              <li><a href="tel:112" class="link-emg">Emergency: call 112</a></li>
              <li class="muted">{{ loc.meta().addressLabel }}</li>
              <li class="muted">Triage desks open 24/7</li>
            </ul>
          </div>
        </div>

        <div class="legal">
          <span>&copy; {{ year }} Life-Grid. A final-year project; not a substitute for emergency services.</span>
          <button type="button" class="btn btn-quiet btn-sm top" (click)="toTop()">Back to top <i class="bi bi-arrow-up" aria-hidden="true"></i></button>
        </div>
      </div></div>
    </footer>
  `,
  styles: `
    :host { display: block; }
    .foot { padding: 0 0 1.5rem; }
    .wrap { max-width: 1240px; margin: 0 auto; padding: 0 1.5rem; }
    .card { background: var(--paper); border-radius: var(--radius-xl); padding: 0 2rem; box-shadow: 0 1px 2px rgba(14, 26, 58, 0.04); }

    .close { padding: 0 1.5rem; max-width: 1240px; margin: 0 auto 1rem; }
    .close-row { display: flex; align-items: center; justify-content: space-between; gap: 1.5rem; flex-wrap: wrap; padding: 2.5rem; border-radius: var(--radius-xl); background: var(--blue); color: #fff; }
    .close h2 { margin: 0; font-size: clamp(1.6rem, 3vw, 2.3rem); font-weight: 500; letter-spacing: -0.04em; line-height: 1.05; max-width: 20ch; color: #fff; }
    .close-actions { display: flex; gap: 0.6rem; flex-wrap: wrap; }
    .close .call { border: 1px solid rgba(255, 255, 255, 0.5); color: #fff; background: transparent; }
    .close .call:hover { background: rgba(255, 255, 255, 0.12); color: #fff; }

    .live { display: flex; align-items: center; flex-wrap: wrap; gap: 0.35rem 0.5rem; padding: 1.25rem 0; border-bottom: 1px solid var(--line); font-size: 0.9rem; color: var(--ink-2); }
    .live strong { color: var(--ink); font-family: var(--font-mono); font-weight: 500; }
    .live .live-dot { margin-right: 0.3rem; --live: var(--ok); }
    .live-paused { color: var(--ink-3); }
    .live-link { margin-left: auto; font-weight: 500; text-decoration: none; }
    .live-link:hover { text-decoration: underline; }

    .grid { display: grid; grid-template-columns: 1.6fr repeat(4, minmax(0, 1fr)); gap: 2rem; padding: 2.5rem 0; }
    .brand-logo { display: inline-flex; text-decoration: none; }
    .brand p { color: var(--ink-3); margin: 0.9rem 0 1.1rem; max-width: 32ch; font-size: 0.92rem; }
    .col h3 { font-size: 0.85rem; font-weight: 500; margin: 0.3rem 0 0.9rem; letter-spacing: 0; color: var(--ink-3); }
    .col ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 0.55rem; }
    .col a { text-decoration: none; color: var(--ink); font-size: 0.92rem; }
    .col a:hover { color: var(--blue); }
    .col .link-emg { color: var(--alert); }
    .col .muted { color: var(--ink-3); font-size: 0.88rem; }

    .legal { display: flex; align-items: center; gap: 0.75rem 1.5rem; flex-wrap: wrap; padding: 1.1rem 0 1.4rem; border-top: 1px solid var(--line); font-size: var(--text-meta); color: var(--ink-3); }
    .top { margin-left: auto; }

    @media (max-width: 991.98px) {
      .grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .brand { grid-column: 1 / -1; }
    }
    @media (max-width: 575.98px) {
      .wrap, .close { padding: 0 0.75rem; }
      .card { padding: 0 1.1rem; }
      .close-row { padding: 1.75rem 1.25rem; }
      .close-actions, .close-actions .btn { width: 100%; }
      .live-link { margin-left: 0; width: 100%; }
    }
  `,
})
export class FooterComponent {
  readonly showBanner = input(true);
  protected readonly auth = inject(AuthService);
  protected readonly loc = inject(LocationService);
  protected readonly sos = inject(SosService);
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
