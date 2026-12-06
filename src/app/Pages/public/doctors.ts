import { Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Header } from '../../Component/header/header';
import { FooterComponent } from '../../Component/footer/footer';
import { AuthService } from '../../core/services/auth.service';
import { DbService } from '../../core/services/db.service';
import { HospitalService, fullName } from '../../core/services/hospital.service';
import { LocationService } from '../../core/services/location.service';
import { Profile } from '../../core/models';

const PORTRAITS = [
  '/images/doc-1.jpg',
  '/images/doc-2.jpg',
  '/images/doc-3.jpg',
  '/images/doc-4.jpg',
  '/images/doc-5.jpg',
  '/images/doc-6.jpg',
];

@Component({
  selector: 'app-public-doctors',
  imports: [Header, FooterComponent],
  template: `
    <app-header />

    <main id="main" class="pg">
      <section class="wrap head-sec">
        <span class="carely-pill">Our Doctors</span>
        <h1>Clinic doctors in {{ loc.city() }}</h1>
        <p class="sub">
          Book an outpatient appointment directly with any doctor on rota across our registered hospitals in {{ loc.city() }}.
        </p>

        <div class="seg filter-bar" role="group" aria-label="Filter doctors by department">
          @for (dept of departments(); track dept) {
            <button type="button" [attr.aria-pressed]="selectedDept() === dept" (click)="selectedDept.set(dept)">
              {{ dept }}
            </button>
          }
        </div>
      </section>

      <section class="wrap grid-sec">
        <div class="doc-grid">
          @for (row of filtered(); track row.doc.id) {
            <article class="doc-card">
              <div class="doc-img-wrap">
                <img [src]="row.photo" [alt]="fullName(row.doc)" />
                <span class="doc-hosp-tag">{{ row.hospitalName }}</span>
              </div>
              <div class="doc-foot">
                <div>
                  <h2>{{ fullName(row.doc) }}</h2>
                  <p>{{ row.deptName }}</p>
                </div>
                <button
                  type="button"
                  class="doc-plus"
                  [attr.aria-label]="'View ' + fullName(row.doc) + ' schedule and book'"
                  (click)="activeDoc.set(row)"
                >
                  <i class="bi bi-plus-lg" aria-hidden="true"></i>
                </button>
              </div>
            </article>
          }
        </div>
      </section>
    </main>

    @if (activeDoc(); as row) {
      <div class="lg-scrim" (click)="activeDoc.set(null)">
        <div class="lg-dialog doc-modal" role="dialog" aria-modal="true" (click)="$event.stopPropagation()">
          <div class="dm-top">
            <img [src]="row.photo" [alt]="fullName(row.doc)" />
            <div>
              <span class="carely-pill">{{ row.deptName }}</span>
              <h2>{{ fullName(row.doc) }}</h2>
              <p><i class="bi bi-hospital" aria-hidden="true"></i> {{ row.hospitalName }}, {{ loc.city() }}</p>
            </div>
            <button type="button" class="btn btn-icon btn-ghost ms-auto" aria-label="Close" (click)="activeDoc.set(null)">
              <i class="bi bi-x-lg" aria-hidden="true"></i>
            </button>
          </div>

          <div class="dm-meta">
            <div><small>Clinic Days</small><strong>{{ row.daysCount }} days / week</strong></div>
            <div><small>Slot Duration</small><strong>20 min outpatient slot</strong></div>
          </div>

          <div class="dm-foot">
            <button type="button" class="pill pill-light" (click)="activeDoc.set(null)">Close</button>
            <button type="button" class="pill pill-dark" (click)="bookDoctor(row.doc)">Book appointment</button>
          </div>
        </div>
      </div>
    }

    <app-footer />
  `,
  styles: `
    .wrap { max-width: 1240px; margin: 0 auto; padding: 0 1.5rem; }
    .pg { background: #ffffff; }
    .head-sec { text-align: center; padding: 3.25rem 1.5rem 2.25rem; display: flex; flex-direction: column; align-items: center; }
    .head-sec h1 { font-size: clamp(2rem, 4vw, 3rem); margin: 1rem 0 0.6rem; }
    .sub { color: var(--ink-2); max-width: 40rem; margin: 0 0 1.75rem; font-size: 1.04rem; }
    .filter-bar { max-width: 100%; overflow-x: auto; }
    .grid-sec { padding-bottom: 4rem; }
    .doc-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 1.35rem; }
    .doc-img-wrap { position: relative; height: 290px; }
    .doc-hosp-tag {
      position: absolute; top: 12px; left: 12px; right: 12px; width: fit-content; max-width: calc(100% - 24px);
      background: rgba(255, 255, 255, 0.94); color: var(--ink); font-size: 0.74rem; font-weight: 600;
      padding: 0.28rem 0.7rem; border-radius: 999px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }

    .doc-modal { max-width: 500px; padding: 1.5rem; }
    .dm-top { display: flex; gap: 1rem; align-items: flex-start; margin-bottom: 1.15rem; }
    .dm-top img { width: 76px; height: 76px; border-radius: 16px; object-fit: cover; object-position: top; }
    .dm-top h2 { margin: 0.45rem 0 0.2rem; font-size: 1.3rem; }
    .dm-top p { margin: 0; font-size: 0.85rem; color: var(--ink-2); }
    .dm-meta { display: grid; grid-template-columns: 1fr 1fr; gap: 0.75rem; background: var(--surface-sunk); border-radius: 16px; padding: 0.9rem 1rem; margin-bottom: 1.25rem; }
    .dm-meta small { display: block; color: var(--ink-3); font-size: 0.74rem; }
    .dm-foot { display: flex; justify-content: flex-end; gap: 0.65rem; flex-wrap: wrap; }

    @media (max-width: 991.98px) { .doc-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    @media (max-width: 575.98px) {
      .wrap { padding: 0 1rem; }
      .doc-grid, .dm-meta { grid-template-columns: 1fr; }
    }
  `,
})
export class PublicDoctorsPage {
  private readonly db = inject(DbService);
  private readonly hs = inject(HospitalService);
  protected readonly loc = inject(LocationService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  protected readonly fullName = fullName;

  protected readonly selectedDept = signal('View All');
  protected readonly activeDoc = signal<{
    doc: Profile;
    deptName: string;
    hospitalName: string;
    photo: string;
    daysCount: number;
  } | null>(null);

  private readonly cityDoctors = computed(() => {
    const cityIds = new Set(this.hs.inCity(this.loc.city()).map((h) => h.id));
    return this.db
      .profiles()
      .filter((p) => p.role === 'doctor' && p.hospital_id && cityIds.has(p.hospital_id))
      .map((doc, idx) => ({
        doc,
        deptName: this.hs.department(doc.department_id)?.name ?? 'General Medicine',
        hospitalName: this.hs.hospital(doc.hospital_id)?.name ?? '',
        photo: PORTRAITS[idx % PORTRAITS.length],
        daysCount: this.hs.workingDays(doc.id).length,
      }));
  });

  protected readonly departments = computed(() => {
    const names = Array.from(new Set(this.cityDoctors().map((r) => r.deptName))).sort();
    return ['View All', ...names];
  });

  protected readonly filtered = computed(() => {
    const d = this.selectedDept();
    return d === 'View All' ? this.cityDoctors() : this.cityDoctors().filter((r) => r.deptName === d);
  });

  protected bookDoctor(doc: Profile): void {
    this.activeDoc.set(null);
    if (!this.auth.isSignedIn()) {
      this.router.navigate(['/register']);
      return;
    }
    this.router.navigate(['/patient/book'], {
      queryParams: { hospital: doc.hospital_id, dept: doc.department_id || null },
    });
  }
}
