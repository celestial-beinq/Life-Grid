import { Component, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { LocationService } from '../../core/services/location.service';
import { CarelyHubService } from '../../core/services/carely-hub.service';
import { ToastService } from '../../core/services/toast.service';
import { LogoComponent } from '../../shared/logo';

/** Shared Carely curved pink newsletter + dark 4-column Life-Grid footer. */
@Component({
  selector: 'app-footer',
  imports: [RouterLink, FormsModule, LogoComponent],
  template: `
    @if (showNewsletter()) {
      <section class="nl-wrap" aria-labelledby="nl-heading">
        <div class="nl-arch">
          <div class="wrap nl-inner">
            <span class="carely-pill">Stay Informed</span>
            <h2 id="nl-heading">Subscribe to our Newsletter</h2>
            <p class="nl-sub">
              Get the latest health tips, vaccination reminders, and Life-Grid updates delivered straight to your inbox.
            </p>

            <form class="nl-form" (ngSubmit)="subscribe()" novalidate>
              <i class="bi bi-envelope" aria-hidden="true"></i>
              <label class="visually-hidden" for="nl-email">Email address</label>
              <input
                id="nl-email"
                name="email"
                type="email"
                placeholder="Enter your email address"
                [ngModel]="email()"
                (ngModelChange)="email.set($event)"
              />
              <button type="submit" class="pill pill-dark">Subscribe</button>
            </form>

            @if (hub.newsletterEmail(); as saved) {
              <p class="nl-confirm" role="status">
                <i class="bi bi-check-circle-fill" aria-hidden="true"></i>
                Subscribed with <strong>{{ saved }}</strong>
              </p>
            } @else {
              <p class="nl-privacy">
                <i class="bi bi-lock-fill" aria-hidden="true"></i>
                We respect your privacy, <strong>unsubscribe anytime</strong>
              </p>
            }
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
            Medical records, immunization tracking, outpatient clinic bookings, live queues, and 24/7 emergency bed referrals for {{ loc.city() }}.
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
            <li><a routerLink="/doctors">Our doctors</a></li>
            <li><a routerLink="/records">Medical records</a></li>
            <li><a routerLink="/vaccinations">Vaccination tracker</a></li>
            <li><a routerLink="/medications">Medication tracker</a></li>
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
            <li><a routerLink="/consult">Video consultation</a></li>
            <li><a routerLink="/patient/emergency">Emergency help</a></li>
          </ul>
        </div>

        <div>
          <h3>Hospitals</h3>
          <ul>
            <li><a routerLink="/" fragment="how">How it works</a></li>
            <li><a routerLink="/" fragment="pricing">Care plans</a></li>
            <li><a routerLink="/blog">Health blog</a></li>
            <li><a routerLink="/login">Staff sign in</a></li>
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

    /* Curved Orchid-Pink Newsletter */
    .nl-wrap {
      background: transparent;
      padding-top: 3.5rem;
      overflow: hidden;
    }
    .nl-arch {
      background: linear-gradient(180deg, #fa9cff 0%, #f486fb 100%);
      border-top-left-radius: 50% 68px;
      border-top-right-radius: 50% 68px;
      padding: 4.75rem 0 4.5rem;
      text-align: center;
      color: var(--ink);
    }
    .nl-inner {
      display: flex;
      flex-direction: column;
      align-items: center;
    }
    .nl-inner h2 {
      font-size: clamp(2rem, 4vw, 3rem);
      font-weight: 600;
      margin: 1.25rem 0 0.75rem;
      color: var(--ink);
      letter-spacing: -0.03em;
    }
    .nl-sub {
      color: rgba(20, 20, 22, 0.78);
      font-size: 1.05rem;
      max-width: 34rem;
      margin: 0 0 2rem;
    }
    .nl-form {
      width: 100%;
      max-width: 640px;
      background: #ffffff;
      border-radius: 999px;
      padding: 6px 6px 6px 22px;
      display: flex;
      align-items: center;
      gap: 0.75rem;
      box-shadow: 0 12px 32px rgba(20, 20, 22, 0.1);
    }
    .nl-form i {
      color: var(--ink-3);
      font-size: 1.1rem;
      flex: none;
    }
    .nl-form input {
      flex: 1;
      min-width: 0;
      border: 0;
      background: transparent;
      font: inherit;
      color: var(--ink);
      outline: none;
      height: 44px;
    }
    .nl-form input::placeholder { color: var(--ink-3); }
    .nl-form .pill {
      height: 46px;
      padding: 0 1.85rem;
      flex: none;
    }
    .nl-privacy, .nl-confirm {
      margin: 1.25rem 0 0;
      font-size: 0.875rem;
      color: rgba(20, 20, 22, 0.82);
      display: inline-flex;
      align-items: center;
      gap: 0.45rem;
    }
    .nl-confirm { color: #064e3b; font-weight: 500; }

    /* Dark Obsidian Footer */
    .foot {
      background: var(--surface-ink);
      color: var(--ink-on-dark);
      padding: 4.5rem 0 2.25rem;
    }
    .foot-grid {
      display: grid;
      grid-template-columns: 1.65fr repeat(3, minmax(0, 0.9fr)) minmax(0, 1.15fr);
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
      transition: background-color var(--dur-fast) var(--ease), color var(--dur-fast) var(--ease), border-color var(--dur-fast) var(--ease);
    }
    .foot-locs button:hover:not([aria-pressed='true']) { color: #fff; border-color: rgba(255, 255, 255, 0.45); }
    .foot-locs button[aria-pressed='true'] { background: var(--pink); border-color: var(--pink); color: var(--ink); font-weight: 600; }

    .foot h3 { color: #fff; font-size: 0.9375rem; font-weight: 600; margin: 0.25rem 0 1rem; letter-spacing: -0.01em; }
    .foot ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 0.65rem; }
    .foot ul a { color: var(--ink-on-dark-2); text-decoration: none; font-size: 0.92rem; transition: color var(--dur-fast) var(--ease); }
    .foot ul a:hover { color: var(--pink); }
    .foot-ico, .foot-meta { display: inline-flex; align-items: center; gap: 0.5rem; font-size: 0.92rem; }
    .foot-meta { color: var(--ink-on-dark-2); }
    .foot-ico i, .foot-meta i { color: var(--pink); font-size: 0.95rem; flex: none; }
    .foot-emg { color: #fda4af !important; font-weight: 600; }
    .foot-emg i { color: #fda4af; }
    .foot-bottom {
      display: flex; justify-content: space-between; align-items: center; gap: 1rem 2rem; flex-wrap: wrap;
      margin-top: 3.25rem; padding-top: 1.5rem; border-top: 1px solid rgba(255, 255, 255, 0.12);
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
      .nl-arch { border-top-left-radius: 50% 34px; border-top-right-radius: 50% 34px; padding: 3.5rem 0 3rem; }
      .nl-form { flex-direction: column; border-radius: 22px; padding: 0.875rem; align-items: stretch; }
      .nl-form i { display: none; }
      .nl-form input { text-align: center; }
      .nl-form .pill { width: 100%; }
      .foot { padding: 3rem 0 1.75rem; }
      .foot-grid { grid-template-columns: 1fr; gap: 1.75rem; }
    }
  `,
})
export class FooterComponent {
  readonly showNewsletter = input(true);
  protected readonly auth = inject(AuthService);
  protected readonly loc = inject(LocationService);
  protected readonly hub = inject(CarelyHubService);
  private readonly toast = inject(ToastService);

  protected readonly year = new Date().getFullYear();
  protected readonly email = signal('');

  protected subscribe(): void {
    const val = this.email().trim();
    if (!val || !val.includes('@')) {
      this.toast.show('Enter a valid email address to subscribe.', 'danger');
      return;
    }
    this.hub.subscribeNewsletter(val);
    this.email.set('');
    this.toast.show('Subscribed to Life-Grid health updates.', 'success');
  }
}
