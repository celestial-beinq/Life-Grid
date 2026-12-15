import { Component, PLATFORM_ID, computed, inject, input } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { LocationService } from '../../core/services/location.service';
import { HospitalService } from '../../core/services/hospital.service';
import { LogoComponent } from '../../shared/logo';

/**
 * Shared public footer: one dark rounded panel with a closing call to action,
 * a live capacity line for the chosen city, link columns and a legal bar.
 */
@Component({
  selector: 'app-footer',
  imports: [RouterLink, LogoComponent],
  template: `
    <div class="foot-outer">
      <footer class="foot">
        @if (showBanner()) {
          <section class="close" aria-labelledby="foot-cta">
            <h2 id="foot-cta">Your next hospital visit starts on your phone.</h2>
            <div class="tiles">
              <a class="tile tile-book" [routerLink]="auth.user() ? '/patient/book' : '/register'">
                <span class="tile-top">
                  <i class="bi bi-calendar2-plus" aria-hidden="true"></i>
                  <span class="tile-go" aria-hidden="true"><i class="bi bi-arrow-up-right"></i></span>
                </span>
                <span class="tile-title">Book a visit</span>
                <span class="tile-sub">Pick a doctor and a time. Free for patients.</span>
              </a>
              <a class="tile tile-emg" href="tel:112">
                <span class="tile-top">
                  <i class="bi bi-telephone-fill" aria-hidden="true"></i>
                  <span class="tile-go" aria-hidden="true"><i class="bi bi-arrow-up-right"></i></span>
                </span>
                <span class="tile-title">Emergency? Call 112</span>
                <span class="tile-sub">Then use Life-Grid to find a free bed.</span>
              </a>
            </div>
          </section>
        }

        <div class="live" role="status">
          <span class="pulse" aria-hidden="true"></span>
          <span>Live now in <strong>{{ loc.city() }}</strong></span>
          <span class="live-sep" aria-hidden="true"></span>
          <span><strong>{{ stats().hospitals }}</strong> {{ stats().hospitals === 1 ? 'hospital' : 'hospitals' }}</span>
          <span class="live-sep" aria-hidden="true"></span>
          <span><strong>{{ stats().beds }}</strong> beds free</span>
          @if (stats().paused) {
            <span class="live-sep" aria-hidden="true"></span>
            <span class="live-paused">{{ stats().paused }} paused</span>
          }
          <a routerLink="/queue" class="live-link">See the live queue <i class="bi bi-arrow-right" aria-hidden="true"></i></a>
        </div>

        <div class="grid">
          <div class="brand">
            <a routerLink="/" class="brand-logo" aria-label="Life-Grid home"><app-logo [onDark]="true" /></a>
            <p>Clinic bookings, live queues and emergency referrals to hospitals with free beds.</p>
            <div class="cities" role="group" aria-label="Choose your city">
              @for (opt of loc.options; track opt.city) {
                <button type="button" [attr.aria-pressed]="loc.city() === opt.city" (click)="loc.setCity(opt.city)">{{ opt.city }}</button>
              }
            </div>
          </div>

          <nav class="col" aria-labelledby="f-services">
            <h3 id="f-services">Services</h3>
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
                <li><a routerLink="/register">Book an appointment</a></li>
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
              <li><a href="tel:112" class="link-emg"><i class="bi bi-telephone-fill" aria-hidden="true"></i> Emergency: 112</a></li>
              <li class="muted">{{ loc.meta().addressLabel }}</li>
              <li class="muted">Triage desks open 24/7</li>
            </ul>
          </div>
        </div>

        <div class="legal">
          <span>© {{ year }} Life-Grid. All rights reserved.</span>
          <span class="legal-note">Life-Grid is not an ambulance service. In a life-threatening emergency, call <a href="tel:112">112</a>.</span>
          <button type="button" class="top" (click)="toTop()" aria-label="Back to top"><i class="bi bi-arrow-up" aria-hidden="true"></i></button>
        </div>
      </footer>
    </div>
  `,
  styles: `
    :host { display: block; }
    .foot-outer { padding: 0 .75rem .75rem; margin-top: 4rem; }
    .foot {
      max-width: 1400px; margin: 0 auto; background: var(--surface-ink); color: #fff; border-radius: 36px;
      padding: 3.5rem clamp(1.25rem, 4vw, 4rem) 1.5rem; overflow: hidden;
    }
    .foot a { color: inherit; }

    /* Closing call */
    .close { display: grid; grid-template-columns: 1.1fr 1fr; gap: 2.5rem; align-items: end; padding-bottom: 3rem; border-bottom: 1px solid rgba(255,255,255,.1); }
    .close h2 { color: #fff; font-family: var(--font-display); font-size: clamp(2.2rem, 4.6vw, 3.9rem); line-height: 1.02; letter-spacing: -.005em; margin: 0; max-width: 14ch; }
    .tiles { display: grid; grid-template-columns: 1fr 1fr; gap: .75rem; }
    .tile {
      display: flex; flex-direction: column; gap: .35rem; min-height: 190px; padding: 1.25rem 1.35rem; border-radius: 24px;
      text-decoration: none; transition: transform 200ms ease, background-color 200ms ease;
    }
    .tile:hover { transform: translateY(-3px); }
    .tile-top { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: auto; font-size: 1.35rem; }
    .tile-go { width: 40px; height: 40px; border-radius: 50%; display: grid; place-items: center; font-size: 1rem; transition: transform 200ms ease; }
    .tile:hover .tile-go { transform: rotate(45deg); }
    .tile-title { font-family: var(--font-display); font-size: 1.45rem; font-weight: 600; line-height: 1.1; }
    .tile-sub { font-size: .875rem; opacity: .78; }
    .tile-book { background: var(--pink); color: var(--ink) !important; }
    .tile-book:hover { background: var(--pink-hover); }
    .tile-book .tile-go { background: var(--ink); color: #fff; }
    .tile-emg { background: transparent; color: #fff !important; border: 1.5px solid rgba(255,138,138,.55); }
    .tile-emg:hover { background: rgba(220,38,38,.12); border-color: #ff8a8a; }
    .tile-emg .tile-top > i { color: #ff8a8a; }
    .tile-emg .tile-go { background: #ff8a8a; color: var(--ink); }

    /* Live line */
    .live { display: flex; align-items: center; flex-wrap: wrap; gap: .5rem .85rem; padding: 1.35rem 0; border-bottom: 1px solid rgba(255,255,255,.1); font-size: .95rem; color: rgba(255,255,255,.72); }
    .live strong { color: #fff; font-weight: 700; }
    .live-sep { width: 4px; height: 4px; border-radius: 50%; background: rgba(255,255,255,.3); }
    .live-paused { color: #ff8a8a; }
    .live-link { margin-left: auto; text-decoration: none; font-weight: 600; color: var(--pink) !important; display: inline-flex; align-items: center; gap: .35rem; }
    .live-link i { transition: transform 160ms ease; }
    .live-link:hover i { transform: translateX(3px); }
    .pulse { position: relative; width: 9px; height: 9px; border-radius: 50%; background: #34d399; flex: none; }
    .pulse::after { content: ''; position: absolute; inset: 0; border-radius: 50%; background: #34d399; animation: f-pulse 2s ease-out infinite; }
    @keyframes f-pulse { 0% { transform: scale(1); opacity: .6; } 100% { transform: scale(3); opacity: 0; } }

    /* Columns */
    .grid { display: grid; grid-template-columns: 1.5fr repeat(4, minmax(0, 1fr)); gap: 2.5rem; padding: 3rem 0; }
    .brand-logo { display: inline-flex; text-decoration: none; }
    .brand p { color: rgba(255,255,255,.66); line-height: 1.6; margin: 1rem 0 1.25rem; max-width: 30ch; font-size: .95rem; }
    .cities { display: inline-flex; padding: 4px; border-radius: 999px; background: rgba(255,255,255,.07); gap: 2px; flex-wrap: wrap; }
    .cities button { border: 0; background: transparent; color: rgba(255,255,255,.7); font: 500 .82rem var(--font-ui); padding: .4rem .85rem; border-radius: 999px; }
    .cities button:hover:not([aria-pressed='true']) { color: #fff; }
    .cities button[aria-pressed='true'] { background: #fff; color: var(--ink); font-weight: 700; }
    .col h3 { color: rgba(255,255,255,.5); font-family: var(--font-ui); font-size: .8125rem; font-weight: 600; letter-spacing: 0; margin: .35rem 0 1.1rem; }
    .col ul { list-style: none; margin: 0; padding: 0; display: grid; gap: .7rem; }
    .col a { text-decoration: none; color: #fff; font-size: .95rem; display: inline-flex; align-items: center; gap: .45rem; }
    .col a:hover { color: var(--pink); }
    .col .link-emg { color: #ff8a8a; font-weight: 600; }
    .col .muted { color: rgba(255,255,255,.55); font-size: .9rem; }

    /* Legal bar */
    .legal { display: flex; align-items: center; gap: .75rem 1.5rem; flex-wrap: wrap; padding-top: 1.35rem; border-top: 1px solid rgba(255,255,255,.1); font-size: .85rem; color: rgba(255,255,255,.55); }
    .legal-note a { color: #fff; font-weight: 700; }
    .top { margin-left: auto; width: 42px; height: 42px; border-radius: 50%; border: 1px solid rgba(255,255,255,.2); background: transparent; color: #fff; display: grid; place-items: center; transition: background-color 160ms ease; }
    .top:hover { background: #fff; color: var(--ink); }
    .foot :focus-visible { outline: 2px solid var(--pink); outline-offset: 3px; }

    @media (max-width: 1099.98px) {
      .close { grid-template-columns: minmax(0, 1fr); align-items: start; }
      .grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .brand { grid-column: 1 / -1; }
    }
    @media (max-width: 575.98px) {
      .foot-outer { padding: 0 .5rem .5rem; margin-top: 3rem; }
      .foot { border-radius: 26px; padding-top: 2.5rem; }
      .tiles { grid-template-columns: minmax(0, 1fr); }
      .tile { min-height: 150px; }
      .live-link { margin-left: 0; width: 100%; }
      .grid { gap: 2rem 1.5rem; }
    }
    @media (prefers-reduced-motion: reduce) {
      .pulse::after { animation: none; }
      .tile, .tile-go { transition: none; }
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
