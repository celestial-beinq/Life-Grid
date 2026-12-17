import { Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Header } from '../../Component/header/header';
import { FooterComponent } from '../../Component/footer/footer';
import { AuthService } from '../../core/services/auth.service';
import { DbService } from '../../core/services/db.service';
import { HospitalService, fullName, initials } from '../../core/services/hospital.service';
import { LocationService } from '../../core/services/location.service';
import { Profile } from '../../core/models';

const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

interface DoctorRow {
  doc: Profile;
  deptName: string;
  hospitalName: string;
  initials: string;
  days: string;
  slotMin: number;
}

/** Public doctor directory for the chosen city, filterable by department. */
@Component({
  selector: 'app-public-doctors',
  imports: [Header, FooterComponent],
  template: `
    <app-header />

    <main id="main">
      <section class="pub-head">
        <div class="pub-wrap">
          <h1>Hospital doctors in {{ loc.city() }}</h1>
          <p class="sub">Every doctor on an outpatient rota at a registered hospital in {{ loc.city() }}. Pick one to see free times.</p>
          <div class="chips mt-4" role="group" aria-label="Filter doctors by department">
            @for (dept of departments(); track dept) {
              <button type="button" class="chip" [attr.aria-pressed]="selectedDept() === dept" (click)="selectedDept.set(dept)">{{ dept }}</button>
            }
          </div>
        </div>
      </section>

      <section class="pub-wrap pub-body">
        <p class="count">{{ filtered().length }} {{ filtered().length === 1 ? 'doctor' : 'doctors' }}</p>
        <ul class="doc-grid">
          @for (row of filtered(); track row.doc.id) {
            <li class="doc">
              <div class="doc-top">
                <span class="avatar avatar-lg" aria-hidden="true">{{ row.initials }}</span>
                <div class="doc-id">
                  <h2>{{ fullName(row.doc) }}</h2>
                  <p>{{ row.deptName }}</p>
                </div>
              </div>
              <dl class="facts doc-facts">
                <dt>Hospital</dt><dd>{{ row.hospitalName }}</dd>
                <dt>Hospital days</dt><dd>{{ row.days || 'Not on rota yet' }}</dd>
                <dt>Slot length</dt><dd>{{ row.slotMin ? row.slotMin + ' min' : 'Set by the hospital' }}</dd>
              </dl>
              <button type="button" class="btn btn-quiet w-100" [disabled]="!row.days" (click)="bookDoctor(row.doc)">
                Book with {{ row.doc.title }} {{ row.doc.last_name }}
              </button>
            </li>
          } @empty {
            <li class="panel empty">
              <i class="bi bi-person-badge" aria-hidden="true"></i>
              <h3>No doctors listed in {{ loc.city() }} yet</h3>
              <p>Pick another city from the menu at the top.</p>
            </li>
          }
        </ul>
      </section>
    </main>

    <app-footer [showBanner]="false" />
  `,
  styles: `
    .count { font-size: 0.92rem; color: var(--ink-2); margin: 0 0 0.75rem; }
    .doc-grid { list-style: none; margin: 0 0 2rem; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(min(300px, 100%), 1fr)); gap: 1rem; }
    .doc-grid > .empty { grid-column: 1 / -1; }
    .doc { display: flex; flex-direction: column; gap: 1rem; padding: 1.25rem; background: var(--paper); border: 1px solid var(--line); border-radius: var(--radius-lg); }
    .doc-top { display: flex; gap: 0.85rem; align-items: center; }
    .doc-id { min-width: 0; }
    .doc-id h2 { font-size: 1.05rem; margin: 0; letter-spacing: 0; }
    .doc-id p { margin: 0.1rem 0 0; color: var(--teal); font-weight: 600; font-size: 0.9rem; }
    .doc-facts { grid-template-columns: minmax(84px, auto) minmax(0, 1fr); flex: 1; }
    .doc .btn:not(:disabled):hover { border-color: var(--teal); color: var(--teal); }
  `,
})
export class PublicDoctorsPage {
  private readonly db = inject(DbService);
  private readonly hs = inject(HospitalService);
  protected readonly loc = inject(LocationService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  protected readonly fullName = fullName;

  protected readonly selectedDept = signal('All departments');

  private readonly cityDoctors = computed<DoctorRow[]>(() => {
    const cityIds = new Set(this.hs.inCity(this.loc.city()).map((h) => h.id));
    return this.db
      .profiles()
      .filter((p) => p.role === 'doctor' && p.hospital_id && cityIds.has(p.hospital_id))
      .map((doc) => ({
        doc,
        deptName: this.hs.department(doc.department_id)?.name ?? 'General Medicine',
        hospitalName: this.hs.hospital(doc.hospital_id)?.name ?? '',
        initials: initials(doc),
        days: [...new Set(this.hs.workingDays(doc.id))]
          .sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7))
          .map((d) => DAY[d])
          .join(', '),
        slotMin: this.db.schedules().find((s) => s.doctor_id === doc.id)?.slot_duration_minutes ?? 0,
      }))
      .sort((a, b) => a.deptName.localeCompare(b.deptName) || a.doc.last_name.localeCompare(b.doc.last_name));
  });

  protected readonly departments = computed(() => {
    const names = Array.from(new Set(this.cityDoctors().map((r) => r.deptName))).sort();
    return ['All departments', ...names];
  });

  protected readonly filtered = computed(() => {
    const d = this.selectedDept();
    return d === 'All departments' ? this.cityDoctors() : this.cityDoctors().filter((r) => r.deptName === d);
  });

  protected bookDoctor(doc: Profile): void {
    if (!this.auth.isSignedIn()) {
      this.router.navigate(['/register']);
      return;
    }
    this.router.navigate(['/patient/book'], {
      queryParams: { hospital: doc.hospital_id, dept: doc.department_id || null },
    });
  }
}
