import { Component, computed, inject } from '@angular/core';
import { DbService } from '../../core/services/db.service';
import { minutesSince, todayISO } from '../../core/utils';
import { Paged, PagerComponent } from '../../shared/pager';

/** A wait this long is highlighted. */
const LONG_WAIT_MIN = 60;

/** Pattern 1 — List / Index: today's queue at each hospital, busiest first. */
@Component({
  selector: 'app-admin-queues',
  imports: [PagerComponent],
  styleUrl: '../hospital/queue.css',
  template: `
    <div class="page">
      <div class="page-head">
        <div>
          <h1>Live queues</h1>
          <p>Today’s queue at every hospital, busiest first. Updates on its own.</p>
        </div>
      </div>

      <div class="panel metric-grid mb-4">
        <div class="metric"><p class="metric-label">Waiting now</p><p class="metric-value">{{ totals().waiting }}</p><p class="metric-note">{{ totals().emergency }} emergency</p></div>
        <div class="metric"><p class="metric-label">Being seen</p><p class="metric-value">{{ totals().serving }}</p><p class="metric-note">Called or in consultation</p></div>
        <div class="metric"><p class="metric-label">Finished today</p><p class="metric-value">{{ totals().completed }}</p><p class="metric-note">{{ totals().noShows }} {{ totals().noShows === 1 ? 'no-show' : 'no-shows' }}</p></div>
        <div class="metric"><p class="metric-label">Longest wait</p><p class="metric-value">{{ totals().waiting ? totals().longest + ' min' : '–' }}</p><p class="metric-note">Since check-in</p></div>
      </div>

      <div class="panel">
        <div class="table-frame">
          <table class="table table-lg">
            <thead>
              <tr>
                <th scope="col">Hospital</th>
                <th scope="col" class="text-end">Waiting</th>
                <th scope="col" class="text-end">Emergency</th>
                <th scope="col" class="text-end">Being seen</th>
                <th scope="col" class="text-end">Finished</th>
                <th scope="col" class="text-end">No-shows</th>
                <th scope="col" class="text-end">Longest wait</th>
                <th scope="col"><span class="visually-hidden">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              @for (r of pg.rows(); track r.h.id) {
                <tr>
                  <td><span class="fw-medium">{{ r.h.name }}</span> <span class="text-meta ms-1">{{ r.h.city }}</span></td>
                  <td class="text-end tabular">{{ r.waiting }}</td>
                  <td class="text-end tabular">{{ r.emergency }}</td>
                  <td class="text-end tabular">{{ r.serving }}</td>
                  <td class="text-end tabular">{{ r.completed }}</td>
                  <td class="text-end tabular">{{ r.noShows }}</td>
                  <td class="text-end tabular" [class.long]="r.longest >= longWait">{{ r.waiting ? r.longest + ' min' : '–' }}</td>
                  <td class="text-end">
                    <a class="btn btn-quiet btn-sm btn-icon" title="Open waiting room screen" [href]="'/display/' + r.h.id" target="_blank" rel="noopener" [attr.aria-label]="'Open the waiting room screen for ' + r.h.name + ' in a new tab'">
                      <i class="bi bi-display" aria-hidden="true"></i>
                    </a>
                  </td>
                </tr>
              } @empty {
                <tr><td colspan="8"><div class="empty"><h3>No hospitals yet</h3><p>Register a hospital and its queue shows up here.</p></div></td></tr>
              }
            </tbody>
          </table>
        </div>
        <app-pager [pager]="pg" noun="hospitals" />
      </div>
    </div>
  `,
})
export class AdminQueuesPage {
  private readonly db = inject(DbService);
  protected readonly longWait = LONG_WAIT_MIN;

  protected readonly rows = computed(() => {
    const now = this.db.now();
    const today = this.db.queues().filter((q) => q.queue_date === todayISO(new Date(now)));
    return this.db
      .hospitals()
      .map((h) => {
        const q = today.filter((x) => x.hospital_id === h.id);
        const waiting = q.filter((x) => x.status === 'waiting');
        return {
          h,
          waiting: waiting.length,
          emergency: waiting.filter((x) => x.queue_type === 'emergency').length,
          serving: q.filter((x) => x.status === 'called' || x.status === 'in_consultation').length,
          completed: q.filter((x) => x.status === 'completed').length,
          noShows: q.filter((x) => x.status === 'no_show').length,
          longest: Math.max(0, ...waiting.map((x) => minutesSince(x.checked_in_at, now))),
        };
      })
      .sort((a, b) => b.waiting - a.waiting || a.h.name.localeCompare(b.h.name));
  });

  protected readonly totals = computed(() => {
    const sum = (k: 'waiting' | 'emergency' | 'serving' | 'completed' | 'noShows') => this.rows().reduce((s, r) => s + r[k], 0);
    return {
      waiting: sum('waiting'), emergency: sum('emergency'), serving: sum('serving'), completed: sum('completed'), noShows: sum('noShows'),
      longest: Math.max(0, ...this.rows().map((r) => r.longest)),
    };
  });
  protected readonly pg = new Paged(() => this.rows(), 10);
}
