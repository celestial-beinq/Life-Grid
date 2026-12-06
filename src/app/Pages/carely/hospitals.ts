import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Header } from '../../Component/header/header';
import { FooterComponent } from '../../Component/footer/footer';
import { HospitalMapComponent } from '../../shared/hospital-map';
import { AuthService } from '../../core/services/auth.service';
import { HospitalService } from '../../core/services/hospital.service';
import { LocationService } from '../../core/services/location.service';
import { Hospital } from '../../core/models';

@Component({
  selector: 'app-carely-hospitals',
  imports: [FormsModule, Header, FooterComponent, HospitalMapComponent],
  template: `
    <app-header />

    <main id="main" class="pg">
      <section class="wrap hero-band">
        <span class="carely-pill">Find a Hospital</span>
        <h1>Find a Hospital in {{ loc.city() }}</h1>
        <p class="sub">
          Search verified hospitals near you with live emergency bed capacity, active departments, and instant appointment booking.
        </p>

        <div class="search-shell">
          <div class="search-box">
            <i class="bi bi-search" aria-hidden="true"></i>
            <label class="visually-hidden" for="hosp-search">Search hospitals or departments</label>
            <input
              id="hosp-search"
              type="search"
              placeholder="Search hospital name, street, or department..."
              [ngModel]="query()"
              (ngModelChange)="query.set($event)"
            />
            <button type="button" class="pill pill-dark" (click)="query.set(query().trim())">Search</button>
          </div>

          <div class="filters-row">
            <div class="seg" role="group" aria-label="Switch city">
              @for (opt of loc.options; track opt.city) {
                <button type="button" [attr.aria-pressed]="loc.city() === opt.city" (click)="switchCity(opt.city)">
                  {{ opt.city }}
                </button>
              }
            </div>

            <div class="chip-bar" role="group" aria-label="Filter hospitals">
              @for (f of filters; track f) {
                <button
                  type="button"
                  class="filter-chip"
                  [class.active]="filter() === f"
                  (click)="filter.set(f)"
                >
                  {{ f }}
                </button>
              }
            </div>
          </div>
        </div>
      </section>

      <section class="wrap split-section">
        <div class="list-col">
          <div class="list-head">
            <span><strong>{{ rows().length }}</strong> hospitals in {{ loc.city() }}</span>
            @if (query() || filter() !== 'All') {
              <button type="button" class="clear-btn" (click)="query.set(''); filter.set('All')">Reset filters</button>
            }
          </div>

          @for (row of rows(); track row.h.id) {
            @let st = bedStatus(row.h);
            <article
              class="h-item"
              [class.selected]="selectedHospitalId() === row.h.id"
              (click)="selectedHospitalId.set(row.h.id)"
            >
              <img src="/images/hospital-exterior.jpg" [alt]="row.h.name" class="h-thumb" />
              <div class="h-body">
                <div class="h-top">
                  <h2>{{ row.h.name }}</h2>
                  <span class="bed-tag" [class]="'bed-tag bed-' + st.tone">{{ st.label }}</span>
                </div>
                <p class="h-addr">
                  <i class="bi bi-geo-alt" aria-hidden="true"></i>
                  {{ row.h.address }}, {{ row.h.city }}
                </p>
                <p class="h-depts">
                  {{ row.depts.map((d) => d.name).join(' · ') }}
                </p>
              </div>
              <div class="h-actions" (click)="$event.stopPropagation()">
                <button type="button" class="pill pill-dark btn-xs" (click)="book(row.h.id)">
                  Book Slot
                </button>
                <a [href]="'tel:' + row.h.emergency_phone" class="pill pill-light btn-xs">
                  <i class="bi bi-telephone" aria-hidden="true"></i> Call
                </a>
              </div>
            </article>
          } @empty {
            <div class="panel empty">
              <i class="bi bi-hospital" aria-hidden="true"></i>
              <h3>No hospitals match your filter</h3>
              <p>Try clearing the search query or switching to another city.</p>
              <button type="button" class="pill pill-dark" (click)="query.set(''); filter.set('All')">Show all</button>
            </div>
          }
        </div>

        <div class="map-col">
          <app-hospital-map
            [hospitals]="rows().map((r) => r.h)"
            [city]="loc.city()"
            [selectedId]="selectedHospitalId()"
            (selectHospital)="selectedHospitalId.set($event)"
            (bookHospital)="book($event)"
          />
        </div>
      </section>
    </main>

    <app-footer />
  `,
  styles: `
    .wrap { max-width: 1240px; margin: 0 auto; padding: 0 1.5rem; }
    .pg { background: var(--canvas); padding-bottom: 2rem; }
    .hero-band { padding: 3rem 1.5rem 2rem; }
    .hero-band h1 { font-size: clamp(2rem, 4vw, 3rem); margin: 1rem 0 0.6rem; }
    .sub { color: var(--ink-2); font-size: 1.05rem; margin: 0 0 1.75rem; max-width: 42rem; }

    .search-shell {
      background: #ffffff;
      border: 1px solid var(--border);
      border-radius: 24px;
      padding: 1.125rem;
      box-shadow: var(--shadow-soft);
      display: flex;
      flex-direction: column;
      gap: 1rem;
    }
    .search-box {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      background: var(--surface-sunk);
      border-radius: 999px;
      padding: 5px 5px 5px 18px;
    }
    .search-box i { color: var(--ink-3); font-size: 1rem; }
    .search-box input {
      flex: 1; min-width: 0; border: 0; background: transparent;
      font: inherit; color: var(--ink); outline: none; height: 42px;
    }
    .filters-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 0.75rem;
    }
    .chip-bar { display: flex; flex-wrap: wrap; gap: 0.45rem; }
    .filter-chip {
      border: 1px solid var(--border-strong);
      background: #ffffff;
      color: var(--ink-2);
      border-radius: 999px;
      padding: 0.4rem 0.95rem;
      font-size: 0.84rem;
      font-weight: 500;
      cursor: pointer;
    }
    .filter-chip.active, .filter-chip:hover {
      background: var(--ink);
      border-color: var(--ink);
      color: #ffffff;
    }

    .split-section {
      display: grid;
      grid-template-columns: 1.1fr 0.9fr;
      gap: 1.5rem;
      align-items: start;
      padding-bottom: 3rem;
    }
    .list-col { display: flex; flex-direction: column; gap: 0.85rem; }
    .list-head {
      display: flex; justify-content: space-between; align-items: center;
      font-size: 0.9rem; color: var(--ink-2); padding: 0 0.25rem;
    }
    .clear-btn { background: none; border: 0; color: var(--teal); font-weight: 600; cursor: pointer; }
    .h-item {
      background: #ffffff;
      border: 1px solid var(--border);
      border-radius: 20px;
      padding: 1rem;
      display: grid;
      grid-template-columns: 92px minmax(0, 1fr) auto;
      gap: 1rem;
      align-items: center;
      cursor: pointer;
      transition: border-color 140ms ease, box-shadow 140ms ease;
    }
    .h-item:hover, .h-item.selected {
      border-color: var(--ink);
      box-shadow: 0 8px 24px rgba(20, 20, 22, 0.06);
    }
    .h-thumb {
      width: 92px; height: 82px; object-fit: cover;
      border-radius: 14px; background: var(--surface-sunk);
    }
    .h-top { display: flex; align-items: center; gap: 0.6rem; flex-wrap: wrap; margin-bottom: 0.25rem; }
    .h-top h2 { font-size: 1.05rem; margin: 0; }
    .bed-tag { font-size: 0.75rem; font-weight: 600; padding: 0.2rem 0.6rem; border-radius: 999px; white-space: nowrap; }
    .bed-ok { background: #e6f6ef; color: var(--teal); }
    .bed-low { background: var(--amber-tint); color: var(--amber); }
    .bed-none { background: var(--emergency-tint); color: var(--emergency); }
    .h-addr { font-size: 0.84rem; color: var(--ink-2); margin: 0 0 0.25rem; }
    .h-depts { font-size: 0.8rem; color: var(--ink-3); margin: 0; }
    .h-actions { display: flex; flex-direction: column; gap: 0.4rem; }
    .btn-xs { height: 34px; padding: 0 0.95rem; font-size: 0.82rem; }
    .map-col { position: sticky; top: 100px; height: 540px; }

    @media (max-width: 991.98px) {
      .split-section { grid-template-columns: 1fr; }
      .map-col { position: static; height: 400px; order: -1; }
    }
    @media (max-width: 575.98px) {
      .wrap { padding: 0 1rem; }
      .h-item { grid-template-columns: 1fr; }
      .h-thumb { width: 100%; height: 150px; }
      .h-actions { flex-direction: row; }
    }
  `,
})
export class CarelyHospitalsPage {
  private readonly hs = inject(HospitalService);
  protected readonly loc = inject(LocationService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly query = signal('');
  protected readonly filter = signal('All');
  protected readonly selectedHospitalId = signal<string | null>(null);
  protected readonly filters = ['All', 'Emergency Open', 'Paediatrics', 'Cardiology', 'General Medicine'];

  protected readonly rows = computed(() => {
    const q = this.query().trim().toLowerCase();
    const f = this.filter();
    return this.hs
      .inCity(this.loc.city())
      .map((h) => ({ h, depts: this.hs.departmentsOf(h.id) }))
      .filter(({ h, depts }) => {
        if (f === 'Emergency Open' && (!h.is_intake_active || h.beds_available === 0)) return false;
        if (f !== 'All' && f !== 'Emergency Open' && !depts.some((d) => d.name.toLowerCase().includes(f.toLowerCase()))) {
          return false;
        }
        if (!q) return true;
        return [h.name, h.address, h.city, ...depts.map((d) => d.name)].join(' ').toLowerCase().includes(q);
      });
  });

  protected switchCity(city: string): void {
    this.loc.setCity(city);
    this.selectedHospitalId.set(null);
  }

  protected bedStatus(h: Hospital): { label: string; tone: 'ok' | 'low' | 'none' } {
    if (!h.is_intake_active) return { label: 'Intake paused', tone: 'none' };
    if (h.beds_available === 0) return { label: 'No beds free', tone: 'none' };
    if (h.beds_available <= 4) return { label: `${h.beds_available} beds free`, tone: 'low' };
    return { label: `${h.beds_available} beds free`, tone: 'ok' };
  }

  protected book(hospitalId: string): void {
    if (!this.auth.isSignedIn()) {
      this.router.navigate(['/register']);
      return;
    }
    this.router.navigate(['/patient/book'], { queryParams: { hospital: hospitalId } });
  }
}
