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
  selector: 'app-hospitals-directory',
  imports: [FormsModule, Header, FooterComponent, HospitalMapComponent],
  template: `
    <app-header />

    <main id="main">
      <section class="pub-head">
        <div class="pub-wrap">
          <h1>Registered hospitals in {{ loc.city() }}</h1>
          <p class="sub">Book outpatient clinics and see emergency beds as each hospital’s triage team updates them.</p>
          <div class="pub-tools">
            <div class="search">
              <i class="bi bi-search" aria-hidden="true"></i>
              <label class="visually-hidden" for="hosp-search">Search hospitals or departments</label>
              <input id="hosp-search" type="search" class="form-control" placeholder="Hospital, area or department"
                     [ngModel]="query()" (ngModelChange)="query.set($event)" />
            </div>
            <div class="seg" role="group" aria-label="Switch city">
              @for (opt of loc.options; track opt.city) {
                <button type="button" [attr.aria-pressed]="loc.city() === opt.city" (click)="switchCity(opt.city)">{{ opt.city }}</button>
              }
            </div>
          </div>
          <div class="chips mt-3" role="group" aria-label="Filter hospitals">
            @for (f of filters; track f) {
              <button type="button" class="chip" [attr.aria-pressed]="filter() === f" (click)="filter.set(f)">{{ f }}</button>
            }
          </div>
        </div>
      </section>

      <section class="pub-wrap pub-body split">
        <div class="list-col">
          <div class="list-head">
            <span><strong>{{ rows().length }}</strong> {{ rows().length === 1 ? 'hospital' : 'hospitals' }} in {{ loc.city() }}</span>
            @if (query() || filter() !== 'All') {
              <button type="button" class="btn btn-ghost btn-sm" (click)="query.set(''); filter.set('All')">Reset filters</button>
            }
          </div>

          <ul class="h-list">
            @for (row of rows(); track row.h.id) {
              @let st = bedStatus(row.h);
              <li class="h-item" [class.selected]="selectedHospitalId() === row.h.id">
                <button type="button" class="h-main" [attr.aria-pressed]="selectedHospitalId() === row.h.id" (click)="selectedHospitalId.set(row.h.id)">
                  <span class="h-name">{{ row.h.name }}</span>
                  <span class="h-addr">{{ row.h.address }}, {{ row.h.city }}</span>
                  <span class="h-depts">{{ row.depts.length }} {{ row.depts.length === 1 ? 'department' : 'departments' }}: {{ deptNames(row.depts) }}</span>
                </button>
                <dl class="h-beds" [class]="'h-beds tone-' + st.tone">
                  <div><dt>Beds free</dt><dd>{{ row.h.is_intake_active ? row.h.beds_available : '—' }}</dd></div>
                  <div><dt>ICU</dt><dd>{{ row.h.is_intake_active ? row.h.icu_available : '—' }}</dd></div>
                  <p class="h-state">{{ st.label }}</p>
                </dl>
                <div class="h-actions">
                  <button type="button" class="btn btn-primary btn-sm" (click)="book(row.h.id)">Book here</button>
                  <a [href]="'tel:' + row.h.emergency_phone" class="btn btn-quiet btn-sm"><i class="bi bi-telephone" aria-hidden="true"></i> Call</a>
                </div>
              </li>
            } @empty {
              <li class="panel empty">
                <i class="bi bi-hospital" aria-hidden="true"></i>
                <h3>No hospitals match these filters</h3>
                <p>Clear the search or pick another city.</p>
                <button type="button" class="btn btn-primary" (click)="query.set(''); filter.set('All')">Show all hospitals</button>
              </li>
            }
          </ul>
        </div>

        <div class="map-col">
          <app-hospital-map
            [hospitals]="mapRows()"
            [city]="loc.city()"
            [selectedId]="selectedHospitalId()"
            (selectHospital)="selectedHospitalId.set($event)"
            (bookHospital)="book($event)"
          />
        </div>
      </section>
    </main>

    <app-footer [showBanner]="false" />
  `,
  styles: `
    .split { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 0.9fr); gap: 1.5rem; align-items: start; padding-bottom: 2rem; }
    .list-head { display: flex; justify-content: space-between; align-items: center; min-height: 34px; font-size: 0.92rem; color: var(--ink-2); margin-bottom: 0.75rem; }
    .h-list { list-style: none; margin: 0; padding: 0; background: var(--paper); border: 1px solid var(--line); border-radius: var(--radius-xl); overflow: hidden; }
    .h-list > .empty { border: 0; border-radius: 0; }
    .h-item { display: grid; grid-template-columns: minmax(0, 1fr) auto; grid-template-areas: 'main beds' 'actions beds'; gap: 0.4rem 1.25rem; padding: 1.1rem 1.25rem; border-bottom: 1px solid var(--line); }
    .h-item:last-child { border-bottom: 0; }
    .h-item.selected { background: var(--teal-tint); box-shadow: inset 3px 0 0 var(--teal); }
    .h-main { grid-area: main; display: flex; flex-direction: column; align-items: flex-start; gap: 0.15rem; border: 0; background: none; padding: 0; text-align: left; color: var(--ink); min-width: 0; }
    .h-name { font-weight: 700; font-size: 1.05rem; line-height: 1.3; }
    .h-main:hover .h-name { color: var(--teal); text-decoration: underline; text-underline-offset: 3px; }
    .h-addr { font-size: 0.88rem; color: var(--ink-2); }
    .h-depts { font-size: var(--text-meta); color: var(--ink-3); }
    .h-actions { grid-area: actions; display: flex; gap: 0.4rem; flex-wrap: wrap; margin-top: 0.5rem; }
    .h-beds { grid-area: beds; display: grid; grid-template-columns: auto auto; gap: 0 1rem; margin: 0; align-content: start; text-align: right; }
    .h-beds dt { font-size: 0.72rem; font-weight: 500; color: var(--ink-3); }
    .h-beds dd { margin: 0; font-size: 1.6rem; font-weight: 700; line-height: 1.1; font-variant-numeric: tabular-nums; }
    .tone-ok dd:first-of-type, .tone-ok div:first-child dd { color: var(--teal); }
    .tone-low div:first-child dd { color: var(--amber); }
    .tone-none dd { color: var(--ink-3); }
    .h-state { grid-column: 1 / -1; margin: 0.35rem 0 0; font-size: 0.75rem; font-weight: 600; color: var(--ink-3); }
    .tone-none .h-state { color: var(--alert); }
    .map-col { position: sticky; top: 120px; height: 560px; }

    @media (max-width: 991.98px) {
      .split { grid-template-columns: minmax(0, 1fr); }
      .map-col { position: static; height: 360px; order: -1; }
    }
    @media (max-width: 479.98px) {
      .h-item { grid-template-columns: minmax(0, 1fr); grid-template-areas: 'main' 'beds' 'actions'; }
      .h-beds { text-align: left; justify-content: start; }
    }
  `,
})
export class PublicHospitalsPage {
  private readonly hs = inject(HospitalService);
  protected readonly loc = inject(LocationService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly query = signal('');
  protected readonly filter = signal('All');
  protected readonly selectedHospitalId = signal<string | null>(null);
  protected readonly filters = ['All', 'Taking emergencies', 'Paediatrics', 'Cardiology', 'General Medicine'];

  protected readonly rows = computed(() => {
    const q = this.query().trim().toLowerCase();
    const f = this.filter();
    return this.hs
      .inCity(this.loc.city())
      .map((h) => ({ h, depts: this.hs.departmentsOf(h.id) }))
      .filter(({ h, depts }) => {
        if (f === 'Taking emergencies' && (!h.is_intake_active || h.beds_available === 0)) return false;
        if (f !== 'All' && f !== 'Taking emergencies' && !depts.some((d) => d.name.toLowerCase().includes(f.toLowerCase()))) {
          return false;
        }
        if (!q) return true;
        return [h.name, h.address, h.city, ...depts.map((d) => d.name)].join(' ').toLowerCase().includes(q);
      });
  });

  protected readonly mapRows = computed(() => this.rows().map((r) => r.h));

  protected deptNames(depts: { name: string }[]): string {
    return depts.map((d) => d.name).join(', ');
  }

  protected switchCity(city: string): void {
    this.loc.setCity(city);
    this.selectedHospitalId.set(null);
  }

  protected bedStatus(h: Hospital): { label: string; tone: 'ok' | 'low' | 'none' } {
    if (!h.is_intake_active) return { label: 'Not taking emergencies', tone: 'none' };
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
