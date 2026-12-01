import { Component, computed, inject } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { HospitalService, fullName } from '../../core/services/hospital.service';
import { QueueService } from '../../core/services/queue.service';
import { EmergencyService } from '../../core/services/emergency.service';
import { DbService } from '../../core/services/db.service';
import { minutesSince } from '../../core/utils';
import { SeverityComponent } from '../../shared/severity';
import { StatusComponent } from '../../shared/status';
import { categoryLabel } from '../../shared/labels';

/** Pattern 4 — Dashboard: live status, no filters, links out to detail pages. */
@Component({
  selector: 'app-hospital-overview',
  imports: [RouterLink, DatePipe, SeverityComponent, StatusComponent],
  templateUrl: './overview.html',
  styleUrl: './overview.css',
})
export class HospitalOverviewPage {
  private readonly auth = inject(AuthService);
  protected readonly hs = inject(HospitalService);
  private readonly queue = inject(QueueService);
  private readonly emergencies = inject(EmergencyService);
  private readonly db = inject(DbService);

  protected readonly fullName = fullName;
  protected readonly categoryLabel = categoryLabel;
  protected readonly now = this.db.now;
  protected readonly hospitalId = computed(() => this.auth.user()!.hospital_id!);
  protected readonly hospital = computed(() => this.hs.hospital(this.hospitalId()));

  private readonly today = computed(() => {
    this.db.queues();
    return this.queue.today(this.hospitalId());
  });
  protected readonly waiting = computed(() => this.today().filter((q) => q.status === 'waiting'));
  protected readonly seen = computed(() => this.today().filter((q) => q.status === 'completed'));
  protected readonly inRoom = computed(() => this.today().filter((q) => q.status === 'called' || q.status === 'in_consultation'));
  protected readonly longestWait = computed(() => Math.max(0, ...this.waiting().map((q) => minutesSince(q.checked_in_at, this.db.now()))));

  protected readonly pending = computed(() => {
    this.db.emergencies();
    return this.emergencies.forHospital(this.hospitalId()).filter((e) => e.status === 'pending');
  });
  protected readonly recentEmergencies = computed(() => {
    this.db.emergencies();
    return this.emergencies.forHospital(this.hospitalId()).slice(0, 5);
  });

  protected readonly load = computed(() => {
    const deps = this.hs.departmentsOf(this.hospitalId());
    const max = Math.max(1, ...deps.map((d) => this.today().filter((q) => q.department_id === d.id).length));
    return deps.map((d) => {
      const rows = this.today().filter((q) => q.department_id === d.id);
      const w = rows.filter((q) => q.status === 'waiting').length;
      return { dept: d, waiting: w, total: rows.length, pct: (rows.length / max) * 100, donePct: rows.length ? ((rows.length - w) / rows.length) * 100 : 0 };
    });
  });

  protected readonly bedsPct = computed(() => {
    const h = this.hospital();
    return h ? Math.round(((h.beds_total - h.beds_available) / h.beds_total) * 100) : 0;
  });

  protected age(iso: string): number {
    return minutesSince(iso, this.db.now());
  }
}
