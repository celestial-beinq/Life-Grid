import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { AnalyticsService } from '../../core/services/analytics.service';
import { AuthService } from '../../core/services/auth.service';
import { HospitalService } from '../../core/services/hospital.service';
import { DbService } from '../../core/services/db.service';
import { BarChartComponent, BarDatum } from '../../shared/bar-chart';

/** Pattern 9 — Analytics: filter row on top, then charts. */
@Component({
  selector: 'app-analytics',
  imports: [BarChartComponent],
  providers: [DatePipe],
  templateUrl: './analytics.html',
  styleUrl: './analytics.css',
})
export class AnalyticsPage {
  private readonly stats = inject(AnalyticsService);
  private readonly auth = inject(AuthService);
  protected readonly hs = inject(HospitalService);
  private readonly db = inject(DbService);
  private readonly date = inject(DatePipe);

  protected readonly range = signal<7 | 14>(14);
  protected readonly dept = signal<string | null>(null);
  protected readonly hospitalId = computed(() => this.auth.user()!.hospital_id!);
  protected readonly departments = computed(() => this.hs.departmentsOf(this.hospitalId()));

  protected readonly s = computed(() => {
    this.db.queues();
    this.db.emergencies();
    return this.stats.forHospital(this.hospitalId(), this.range(), this.dept());
  });

  protected readonly daily = computed<BarDatum[]>(() =>
    this.s().daily.map((d) => ({
      label: this.date.transform(d.date, 'd') ?? d.date,
      sub: this.date.transform(d.date, 'EEE') ?? '',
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

  protected readonly departmentsChart = computed<BarDatum[]>(() =>
    this.s().byDepartment.map((d) => ({ label: d.name, value: d.count })),
  );

  protected readonly busiest = computed(() => {
    const h = [...this.s().waitByHour].sort((a, b) => b.wait - a.wait)[0];
    return h ? `${h.hour % 12 || 12}${h.hour < 12 ? 'am' : 'pm'}` : '–';
  });

  protected readonly acceptRate = computed(() => {
    const { accepted, declined } = this.s();
    const n = accepted + declined;
    return n ? Math.round((accepted / n) * 100) : 0;
  });

  protected exportCsv(): void {
    const s = this.s();
    const rows = [['date', 'visits'], ...s.daily.map((d) => [d.date, String(d.count)])];
    const blob = new Blob([rows.map((r) => r.join(',')).join('\n')], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `lifegrid-visits-${this.range()}d.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }
}
