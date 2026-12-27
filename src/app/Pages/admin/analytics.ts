import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { AnalyticsService, HospitalStats } from '../../core/services/analytics.service';
import { DbService } from '../../core/services/db.service';
import { BarChartComponent, BarDatum } from '../../shared/bar-chart';
import { Paged, PagerComponent } from '../../shared/pager';

const rate = (s: HospitalStats): number | null => (s.accepted + s.declined ? Math.round((s.accepted / (s.accepted + s.declined)) * 100) : null);

/** A CSV cell: quoted, and never read as a formula by a spreadsheet. */
const cell = (v: string | number | null): string => {
  const s = String(v ?? '');
  return `"${(/^[=+\-@\t\r]/.test(s) ? "'" + s : s).replace(/"/g, '""')}"`;
};

/** Pattern 9 — Analytics: every hospital together, then side by side. */
@Component({
  selector: 'app-admin-analytics',
  imports: [BarChartComponent, PagerComponent],
  providers: [DatePipe],
  styleUrl: '../hospital/analytics.css',
  template: `
    <div class="page">
      <div class="page-head">
        <div>
          <h1>Analytics</h1>
          <p>Visits, waits and emergency decisions across all hospitals.</p>
        </div>
        <div class="page-actions">
          <button type="button" class="btn btn-quiet" (click)="exportCsv()"><i class="bi bi-download" aria-hidden="true"></i> Export CSV</button>
        </div>
      </div>

      <div class="filters">
        <div class="seg" role="group" aria-label="Date range">
          @for (n of ranges; track n) {
            <button type="button" [attr.aria-pressed]="range() === n" (click)="range.set(n)">Last {{ n }} days</button>
          }
        </div>
      </div>

      <div class="panel metric-grid mb-4">
        <div class="metric"><p class="metric-label">Outpatient visits</p><p class="metric-value">{{ s().visits }}</p><p class="metric-note">{{ s().noShows }} no-shows</p></div>
        <div class="metric"><p class="metric-label">Average wait</p><p class="metric-value">{{ s().avgWait }} min</p><p class="metric-note">Check-in to call</p></div>
        <div class="metric"><p class="metric-label">Average consultation</p><p class="metric-value">{{ s().avgConsult }} min</p><p class="metric-note">Start to finish</p></div>
        <div class="metric"><p class="metric-label">Emergencies accepted</p><p class="metric-value">{{ rate(s()) === null ? '–' : rate(s()) + '%' }}</p><p class="metric-note">{{ s().accepted }} of {{ s().accepted + s().declined }} decided</p></div>
      </div>

      <div class="charts">
        <section class="panel panel-pad wide" aria-labelledby="ac1">
          <h2 id="ac1" class="c-h">Outpatient visits per day</h2>
          <p class="c-sub">Checked-in patients, all hospitals.</p>
          <app-bar-chart [data]="daily()" label="Outpatient visits per day, all hospitals" [height]="220" [showAverage]="true" />
        </section>

        <section class="panel panel-pad" aria-labelledby="ac2">
          <h2 id="ac2" class="c-h">Average wait by check-in hour</h2>
          <p class="c-sub">Minutes from check-in to being called.</p>
          <app-bar-chart [data]="hourly()" unit="min" label="Average wait in minutes by check-in hour" />
        </section>

        <section class="panel panel-pad" aria-labelledby="ac3">
          <h2 id="ac3" class="c-h">Busiest departments</h2>
          <p class="c-sub">Visits by department name, all hospitals.</p>
          @if (departments().length) {
            <app-bar-chart [data]="departments()" [horizontal]="true" label="Visits by department" />
          } @else {
            <p class="text-secondary-ink mb-0">No visits in this period.</p>
          }
        </section>

        <section class="panel wide" aria-labelledby="ac4">
          <div class="panel-head"><h2 id="ac4">Hospitals compared</h2></div>
          <div class="table-frame">
            <table class="table table-lg">
              <thead>
                <tr>
                  <th scope="col">Hospital</th>
                  <th scope="col" class="text-end">Visits</th>
                  <th scope="col" class="text-end">No-shows</th>
                  <th scope="col" class="text-end">Average wait</th>
                  <th scope="col" class="text-end">Average consultation</th>
                  <th scope="col" class="text-end">Emergencies</th>
                  <th scope="col" class="text-end">Accepted</th>
                </tr>
              </thead>
              <tbody>
                @for (r of pg.rows(); track r.h.id) {
                  <tr>
                    <td class="fw-medium">{{ r.h.name }}</td>
                    <td class="text-end tabular">{{ r.s.visits }}</td>
                    <td class="text-end tabular">{{ r.s.noShows }}</td>
                    <td class="text-end tabular">{{ r.s.visits ? r.s.avgWait + ' min' : '–' }}</td>
                    <td class="text-end tabular">{{ r.s.completed ? r.s.avgConsult + ' min' : '–' }}</td>
                    <td class="text-end tabular">{{ r.s.emergencies }}</td>
                    <td class="text-end tabular">{{ rate(r.s) === null ? '–' : rate(r.s) + '%' }}</td>
                  </tr>
                } @empty {
                  <tr><td colspan="7"><div class="empty"><h3>No hospitals yet</h3><p>Register a hospital to start comparing.</p></div></td></tr>
                }
              </tbody>
            </table>
          </div>
          <app-pager [pager]="pg" noun="hospitals" />
        </section>
      </div>
    </div>
  `,
})
export class AdminAnalyticsPage {
  private readonly stats = inject(AnalyticsService);
  private readonly db = inject(DbService);
  private readonly date = inject(DatePipe);
  protected readonly rate = rate;

  protected readonly ranges = [7, 14, 30] as const;
  protected readonly range = signal<7 | 14 | 30>(14);

  protected readonly s = computed(() => this.stats.forHospital(null, this.range()));

  protected readonly daily = computed<BarDatum[]>(() =>
    this.s().daily.map((d) => ({
      // Unique per bar: a 30-day range can hold the same day number twice.
      label: this.date.transform(d.date, this.range() === 30 ? 'd MMM' : 'd') ?? d.date,
      sub: this.range() === 30 ? undefined : (this.date.transform(d.date, 'EEE') ?? ''),
      detail: this.date.transform(d.date, 'EEE d MMM') ?? d.date,
      value: d.count,
    })),
  );

  protected readonly hourly = computed<BarDatum[]>(() =>
    this.s().waitByHour.map((h) => ({
      label: `${h.hour % 12 || 12}${h.hour < 12 ? 'am' : 'pm'}`,
      detail: `Checked in ${h.hour}:00–${h.hour}:59 (${h.count} patients)`,
      value: h.wait,
    })),
  );

  /** Same-named departments at different hospitals count together. */
  protected readonly departments = computed<BarDatum[]>(() => {
    const byName = new Map<string, number>();
    for (const d of this.s().byDepartment) if (d.count) byName.set(d.name, (byName.get(d.name) ?? 0) + d.count);
    return [...byName].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value).slice(0, 8);
  });

  protected readonly rows = computed(() =>
    this.db
      .hospitals()
      .map((h) => ({ h, s: this.stats.forHospital(h.id, this.range()) }))
      .sort((a, b) => b.s.visits - a.s.visits || a.h.name.localeCompare(b.h.name)),
  );
  protected readonly pg = new Paged(() => this.rows(), 10);

  protected exportCsv(): void {
    const rows: (string | number | null)[][] = [
      ['hospital', 'visits', 'no_shows', 'avg_wait_min', 'avg_consultation_min', 'emergencies', 'accepted', 'declined'],
      ...this.rows().map(({ h, s }) => [h.name, s.visits, s.noShows, s.avgWait, s.avgConsult, s.emergencies, s.accepted, s.declined]),
    ];
    const url = URL.createObjectURL(new Blob([rows.map((r) => r.map(cell).join(',')).join('\n')], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `lifegrid-hospitals-${this.range()}d.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }
}
