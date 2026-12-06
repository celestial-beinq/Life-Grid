import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Header } from '../../Component/header/header';
import { FooterComponent } from '../../Component/footer/footer';
import { CarelyHubService } from '../../core/services/carely-hub.service';
import { ToastService } from '../../core/services/toast.service';

@Component({
  selector: 'app-carely-vaccinations',
  imports: [RouterLink, Header, FooterComponent],
  template: `
    <app-header />

    <main id="main" class="pg">
      <section class="wrap hero-row">
        <div>
          <span class="carely-pill">Vaccination Tracker</span>
          <h1>Keep Every Vaccination on Track, From Birth Through Every Important Milestone</h1>
          <p class="sub">
            Monitor completed doses, view upcoming schedules like MMR and Tdap, and book clinic slots in seconds.
          </p>
          <div class="cta-row">
            <a routerLink="/patient/book" class="pill pill-dark pill-lg">Book Vaccination Clinic</a>
            <a routerLink="/records" class="pill pill-light pill-lg">View Digital Certificate</a>
          </div>
        </div>

        <div class="progress-card">
          <div class="pc-head">
            <span>Immunization Progress</span>
            <span class="pc-pill">Up to date <i class="bi bi-check-circle-fill" aria-hidden="true"></i></span>
          </div>
          <div class="pc-count">
            <strong>{{ hub.vaccineStats().done }} of {{ hub.vaccineStats().total }}</strong>
            <span>milestones completed ({{ hub.vaccineStats().pct }}%)</span>
          </div>
          <div class="pc-track" aria-hidden="true">
            <div class="pc-fill" [style.width.%]="hub.vaccineStats().pct"></div>
          </div>

          <div class="pc-dots">
            @for (v of hub.vaccines().slice(0, 5); track v.id) {
              <div class="dot-item">
                <span class="dot-circle" [class.done]="v.completed">
                  @if (v.completed) { <i class="bi bi-check-lg" aria-hidden="true"></i> }
                </span>
                <small>{{ v.code }}</small>
              </div>
            }
          </div>
        </div>
      </section>

      <section class="wrap list-sec">
        <div class="vax-grid">
          @for (v of hub.vaccines(); track v.id) {
            <article class="vax-card" [class.completed]="v.completed">
              <div class="vax-top">
                <span class="vax-stage">{{ v.ageStage }}</span>
                <button
                  type="button"
                  class="vax-toggle"
                  [class.done]="v.completed"
                  (click)="toggle(v.id, v.name, !v.completed)"
                >
                  @if (v.completed) {
                    <i class="bi bi-check-circle-fill" aria-hidden="true"></i> Completed
                  } @else {
                    <i class="bi bi-circle" aria-hidden="true"></i> Mark Done
                  }
                </button>
              </div>
              <h2>{{ v.code }} — {{ v.name }}</h2>
              <p class="vax-note">{{ v.note }}</p>
              <div class="vax-foot">
                <span><i class="bi bi-hospital" aria-hidden="true"></i> {{ v.clinic }}</span>
                <span class="vax-due">{{ v.dueDate }}</span>
              </div>
            </article>
          }
        </div>
      </section>
    </main>

    <app-footer />
  `,
  styles: `
    .wrap { max-width: 1240px; margin: 0 auto; padding: 0 1.5rem; }
    .pg { background: var(--canvas); }
    .hero-row {
      display: grid; grid-template-columns: 1.15fr 0.85fr; gap: 2.5rem; align-items: center;
      padding: 3.5rem 1.5rem 2.5rem;
    }
    h1 { font-size: clamp(2rem, 3.8vw, 2.9rem); margin: 1rem 0 0.75rem; }
    .sub { color: var(--ink-2); font-size: 1.05rem; margin: 0 0 1.75rem; max-width: 38rem; }
    .cta-row { display: flex; gap: 0.75rem; flex-wrap: wrap; }

    .progress-card {
      background: #ffffff;
      border: 1px solid var(--border);
      border-radius: 26px;
      padding: 1.75rem;
      box-shadow: var(--shadow-card);
    }
    .pc-head { display: flex; justify-content: space-between; align-items: center; font-weight: 600; font-size: 0.95rem; }
    .pc-pill {
      background: #e6f6ef; color: var(--teal); font-size: 0.78rem; padding: 0.25rem 0.7rem;
      border-radius: 999px; display: inline-flex; align-items: center; gap: 0.35rem;
    }
    .pc-count { margin: 1rem 0 0.75rem; display: flex; align-items: baseline; gap: 0.5rem; flex-wrap: wrap; }
    .pc-count strong { font-size: 2rem; letter-spacing: -0.03em; }
    .pc-count span { color: var(--ink-2); font-size: 0.88rem; }
    .pc-track { height: 10px; background: var(--surface-sunk); border-radius: 999px; overflow: hidden; margin-bottom: 1.5rem; }
    .pc-fill { height: 100%; background: var(--ink); border-radius: 999px; transition: width 260ms ease; }
    .pc-dots { display: grid; grid-template-columns: repeat(5, 1fr); gap: 0.5rem; text-align: center; }
    .dot-item { display: flex; flex-direction: column; align-items: center; gap: 0.35rem; }
    .dot-circle {
      width: 36px; height: 36px; border-radius: 50%; border: 1.5px dashed var(--border-strong);
      display: grid; place-items: center; color: var(--ink); font-size: 0.9rem;
    }
    .dot-circle.done { background: var(--pink); border: 1px solid var(--ink); }
    .dot-item small { font-size: 0.72rem; font-weight: 600; color: var(--ink-2); }

    .list-sec { padding-bottom: 4rem; }
    .vax-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 1.125rem; }
    .vax-card {
      background: #ffffff; border: 1px solid var(--border); border-radius: 22px; padding: 1.35rem;
      display: flex; flex-direction: column; gap: 0.5rem;
    }
    .vax-card.completed { border-color: #d8ccf8; background: linear-gradient(180deg, #ffffff 0%, #faf7ff 100%); }
    .vax-top { display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; }
    .vax-stage { font-size: 0.75rem; font-weight: 600; padding: 0.22rem 0.65rem; border-radius: 999px; background: var(--lavender); }
    .vax-toggle {
      border: 1px solid var(--border-strong); background: #fff; color: var(--ink-2);
      border-radius: 999px; padding: 0.25rem 0.7rem; font-size: 0.78rem; font-weight: 600;
      display: inline-flex; align-items: center; gap: 0.35rem; cursor: pointer;
    }
    .vax-toggle.done { background: var(--ink); color: #fff; border-color: var(--ink); }
    .vax-card h2 { font-size: 1.05rem; margin: 0.3rem 0 0; }
    .vax-note { font-size: 0.88rem; color: var(--ink-2); margin: 0; }
    .vax-foot {
      margin-top: auto; padding-top: 0.8rem; border-top: 1px solid var(--border);
      display: flex; justify-content: space-between; font-size: 0.78rem; color: var(--ink-3);
    }
    .vax-due { font-weight: 600; color: var(--teal); }

    @media (max-width: 991.98px) {
      .hero-row { grid-template-columns: 1fr; }
      .vax-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }
    @media (max-width: 575.98px) {
      .wrap { padding: 0 1rem; }
      .vax-grid { grid-template-columns: 1fr; }
    }
  `,
})
export class CarelyVaccinationsPage {
  protected readonly hub = inject(CarelyHubService);
  private readonly toast = inject(ToastService);

  protected toggle(id: string, name: string, willComplete: boolean): void {
    this.hub.toggleVaccine(id);
    this.toast.show(`${name} marked ${willComplete ? 'completed' : 'pending'}.`, 'success');
  }
}
