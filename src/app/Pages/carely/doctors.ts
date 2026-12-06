import { Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Header } from '../../Component/header/header';
import { FooterComponent } from '../../Component/footer/footer';
import { AuthService } from '../../core/services/auth.service';
import { CarelyDoctor, CarelyHubService } from '../../core/services/carely-hub.service';

@Component({
  selector: 'app-carely-doctors',
  imports: [RouterLink, Header, FooterComponent],
  template: `
    <app-header />

    <main id="main" class="pg">
      <section class="wrap head-sec">
        <span class="carely-pill">Our Doctors</span>
        <h1>See Our Range of Doctors</h1>
        <p class="sub">
          Connect with board-certified pediatricians, gynecologists, cardiologists, and orthopedic specialists across partner hospitals.
        </p>

        <div class="seg filter-pill-bar" role="group" aria-label="Filter doctors by specialty">
          @for (sp of specialties; track sp) {
            <button type="button" [attr.aria-pressed]="specialty() === sp" (click)="specialty.set(sp)">
              {{ sp }}
            </button>
          }
        </div>
      </section>

      <section class="wrap grid-sec">
        <div class="doc-grid">
          @for (doc of filtered(); track doc.id) {
            <article class="doc-card">
              <div class="doc-photo-wrap">
                <img [src]="doc.photo" [alt]="doc.name + ' - ' + doc.roleLabel" />
                @if (doc.videoAvailable) {
                  <span class="doc-video-tag"><i class="bi bi-camera-video-fill" aria-hidden="true"></i> Video Ready</span>
                }
              </div>
              <div class="doc-foot">
                <div>
                  <h2>{{ doc.name }}</h2>
                  <p>{{ doc.roleLabel }}</p>
                </div>
                <button
                  type="button"
                  class="doc-plus"
                  [attr.aria-label]="'View ' + doc.name + ' profile and book'"
                  (click)="selectedDoc.set(doc)"
                >
                  <i class="bi bi-plus-lg" aria-hidden="true"></i>
                </button>
              </div>
            </article>
          }
        </div>
      </section>

      <section class="wrap consult-cta">
        <div class="cta-banner">
          <div>
            <span class="carely-pill">Telemedicine</span>
            <h2>Prefer an instant video consultation?</h2>
            <p>Speak privately with licensed specialists from home, review lab results, and receive digital prescriptions.</p>
          </div>
          <a routerLink="/consult" class="pill pill-dark pill-lg">Start Video Consultation</a>
        </div>
      </section>
    </main>

    @if (selectedDoc(); as doc) {
      <div class="lg-scrim" (click)="selectedDoc.set(null)">
        <div class="lg-dialog doc-modal" role="dialog" aria-modal="true" (click)="$event.stopPropagation()">
          <div class="doc-modal-top">
            <img [src]="doc.photo" [alt]="doc.name" />
            <div>
              <span class="carely-pill">{{ doc.specialty }}</span>
              <h2>{{ doc.name }}</h2>
              <p class="m-sub">{{ doc.roleLabel }} · {{ doc.experience }}</p>
              <p class="m-hosp"><i class="bi bi-hospital" aria-hidden="true"></i> {{ doc.hospitalName }} ({{ doc.city }})</p>
            </div>
            <button type="button" class="btn btn-icon btn-ghost ms-auto" aria-label="Close" (click)="selectedDoc.set(null)">
              <i class="bi bi-x-lg" aria-hidden="true"></i>
            </button>
          </div>

          <p class="m-bio">{{ doc.bio }}</p>

          <div class="m-meta">
            <div><small>Next Slot</small><strong>{{ doc.nextSlot }}</strong></div>
            <div><small>Patient Rating</small><strong>★ {{ doc.rating }} / 5.0</strong></div>
          </div>

          <div class="m-actions">
            <button type="button" class="pill pill-light" (click)="router.navigate(['/consult'])">
              <i class="bi bi-camera-video" aria-hidden="true"></i> Video Call
            </button>
            <button type="button" class="pill pill-dark" (click)="bookDoctor(doc)">
              Book Appointment
            </button>
          </div>
        </div>
      </div>
    }

    <app-footer />
  `,
  styles: `
    .wrap { max-width: 1240px; margin: 0 auto; padding: 0 1.5rem; }
    .pg { background: #ffffff; }
    .head-sec {
      text-align: center;
      padding: 3.5rem 1.5rem 2.5rem;
      display: flex;
      flex-direction: column;
      align-items: center;
    }
    .head-sec h1 { font-size: clamp(2.1rem, 4.2vw, 3.1rem); margin: 1.1rem 0 0.65rem; }
    .sub { color: var(--ink-2); max-width: 38rem; margin: 0 0 2rem; font-size: 1.05rem; }
    .filter-pill-bar { padding: 5px; }

    .grid-sec { padding-bottom: 4rem; }
    .doc-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 1.5rem;
    }
    .doc-card {
      border-radius: 24px;
      overflow: hidden;
      background: #f0f0f3;
      border: 1px solid var(--border);
      display: flex;
      flex-direction: column;
      transition: transform 180ms ease, box-shadow 180ms ease;
    }
    .doc-card:hover {
      transform: translateY(-4px);
      box-shadow: var(--shadow-card);
    }
    .doc-photo-wrap {
      position: relative;
      height: 320px;
      background: #ececef;
      overflow: hidden;
    }
    .doc-photo-wrap img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      object-position: top center;
      display: block;
    }
    .doc-video-tag {
      position: absolute;
      top: 14px;
      left: 14px;
      background: rgba(255, 255, 255, 0.92);
      color: var(--ink);
      font-size: 0.74rem;
      font-weight: 600;
      padding: 0.3rem 0.7rem;
      border-radius: 999px;
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
    }
    .doc-foot {
      background: var(--surface-ink);
      color: #ffffff;
      padding: 1.25rem 1.35rem;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 1rem;
    }
    .doc-foot h2 { color: #ffffff; font-size: 1.25rem; margin: 0 0 0.2rem; }
    .doc-foot p { color: var(--ink-on-dark-2); font-size: 0.875rem; margin: 0; }
    .doc-plus {
      width: 40px;
      height: 40px;
      border-radius: 50%;
      border: 0;
      background: var(--pink);
      color: var(--ink);
      display: grid;
      place-items: center;
      font-size: 1.15rem;
      flex: none;
      cursor: pointer;
      transition: transform 140ms ease, background-color 140ms ease;
    }
    .doc-plus:hover { transform: scale(1.08); background: var(--pink-hover); }

    .consult-cta { padding-bottom: 2rem; }
    .cta-banner {
      background: var(--lavender);
      border-radius: 28px;
      padding: 2.5rem;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 2rem;
      flex-wrap: wrap;
    }
    .cta-banner h2 { margin: 0.75rem 0 0.4rem; font-size: 1.75rem; }
    .cta-banner p { margin: 0; color: var(--ink-2); max-width: 36rem; }

    .doc-modal { max-width: 540px; padding: 1.75rem; }
    .doc-modal-top { display: flex; gap: 1rem; align-items: flex-start; margin-bottom: 1.125rem; }
    .doc-modal-top img { width: 84px; height: 84px; border-radius: 18px; object-fit: cover; object-position: top; }
    .doc-modal-top h2 { margin: 0.45rem 0 0.15rem; font-size: 1.35rem; }
    .m-sub { margin: 0; font-size: 0.875rem; color: var(--ink-2); }
    .m-hosp { margin: 0.25rem 0 0; font-size: 0.82rem; color: var(--teal); font-weight: 600; }
    .m-bio { color: var(--ink-2); font-size: 0.95rem; line-height: 1.6; margin: 0 0 1.25rem; }
    .m-meta {
      display: grid; grid-template-columns: 1fr 1fr; gap: 0.75rem;
      background: var(--surface-sunk); border-radius: 16px; padding: 0.9rem 1rem; margin-bottom: 1.35rem;
    }
    .m-meta small { display: block; color: var(--ink-3); font-size: 0.75rem; }
    .m-meta strong { font-size: 0.95rem; }
    .m-actions { display: flex; justify-content: flex-end; gap: 0.65rem; flex-wrap: wrap; }

    @media (max-width: 991.98px) {
      .doc-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }
    @media (max-width: 575.98px) {
      .wrap { padding: 0 1rem; }
      .doc-grid { grid-template-columns: 1fr; }
    }
  `,
})
export class CarelyDoctorsPage {
  private readonly hub = inject(CarelyHubService);
  private readonly auth = inject(AuthService);
  protected readonly router = inject(Router);

  protected readonly specialties = ['View All', 'Cardiologist', 'Gynecologist', 'Pediatricians', 'Orthopedic'];
  protected readonly specialty = signal('View All');
  protected readonly selectedDoc = signal<CarelyDoctor | null>(null);

  protected readonly filtered = computed(() => {
    const s = this.specialty();
    return s === 'View All' ? this.hub.doctors : this.hub.doctors.filter((d) => d.specialty === s);
  });

  protected bookDoctor(doc: CarelyDoctor): void {
    this.selectedDoc.set(null);
    if (!this.auth.isSignedIn()) {
      this.router.navigate(['/register']);
      return;
    }
    this.router.navigate(['/patient/book'], { queryParams: { hospital: doc.hospitalId } });
  }
}
