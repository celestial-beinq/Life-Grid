import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { DbService } from '../../core/services/db.service';
import { HospitalService } from '../../core/services/hospital.service';
import { EmergencyRequest, EmergencyStatus } from '../../core/models';
import { minutesSince, relativeTime, todayISO } from '../../core/utils';
import { Paged, PagerComponent } from '../../shared/pager';
import { SeverityComponent } from '../../shared/severity';
import { StatusComponent } from '../../shared/status';
import { categoryLabel } from '../../shared/labels';

type Filter = EmergencyStatus | 'all';

/** A request still undecided after this long is flagged so someone calls the hospital. */
const OVERDUE_MIN = 10;

const day = (iso: string) => todayISO(new Date(iso));

/**
 * Pattern 1 — List / Index of every hospital's emergency requests. Read-only:
 * accepting and declining stays with the hospital's triage desk. Symptoms are
 * clinical, so they aren't shown here.
 */
@Component({
  selector: 'app-admin-emergencies',
  imports: [DatePipe, PagerComponent, SeverityComponent, StatusComponent],
  styleUrl: '../hospital/queue.css',
  template: `
    <div class="page">
      <div class="page-head">
        <div>
          <h1>Emergencies</h1>
          <p>Requests sent to every hospital in the last 90 days. Hospitals accept or decline them; call one that’s slow to answer.</p>
        </div>
      </div>

      <div class="panel metric-grid mb-4">
        <div class="metric"><p class="metric-label">Awaiting a decision</p><p class="metric-value">{{ stats().pending }}</p><p class="metric-note">{{ stats().overdue }} waiting over ${OVERDUE_MIN} min</p></div>
        <div class="metric"><p class="metric-label">Received today</p><p class="metric-value">{{ stats().today }}</p><p class="metric-note">All hospitals</p></div>
        <div class="metric"><p class="metric-label">Accepted</p><p class="metric-value">{{ stats().rate === null ? '–' : stats().rate + '%' }}</p><p class="metric-note">{{ stats().accepted }} of {{ stats().decided }} decided</p></div>
        <div class="metric"><p class="metric-label">Declined</p><p class="metric-value">{{ stats().rate === null ? '–' : 100 - stats().rate! + '%' }}</p><p class="metric-note">{{ stats().declined }} of {{ stats().decided }} decided</p></div>
        <div class="metric"><p class="metric-label">Average response</p><p class="metric-value">{{ stats().response === null ? '–' : stats().response + ' min' }}</p><p class="metric-note">Request to decision</p></div>
      </div>

      <div class="panel">
        <div class="panel-head flex-wrap">
          <div class="seg" role="group" aria-label="Status">
            @for (f of filters; track f.id) {
              <button type="button" [attr.aria-pressed]="status() === f.id" (click)="status.set(f.id)">{{ f.label }}</button>
            }
          </div>
          <label class="visually-hidden" for="eh">Hospital</label>
          <select id="eh" class="form-select dept" (change)="hospital.set($any($event.target).value)">
            <option value="">All hospitals</option>
            @for (h of db.hospitals(); track h.id) { <option [value]="h.id" [selected]="hospital() === h.id">{{ h.name }}</option> }
          </select>
        </div>
        <div class="table-frame">
          <table class="table table-lg">
            <thead>
              <tr>
                <th scope="col">Reference</th>
                <th scope="col">Emergency</th>
                <th scope="col">Severity</th>
                <th scope="col">Hospital</th>
                <th scope="col">Status</th>
                <th scope="col">Received</th>
                <th scope="col"><span class="visually-hidden">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              @for (e of pg.rows(); track e.id) {
                <tr [class.emg-row]="overdue(e)">
                  <td><span class="code">{{ e.reference }}</span> @if (e.via_sos) { <span class="tag tag-quiet ms-1">SOS</span> }</td>
                  <td>{{ categoryLabel(e.triage_category) }}</td>
                  <td><app-severity [value]="e.severity" /></td>
                  <td>{{ hs.hospital(e.hospital_id)?.name ?? 'Unknown hospital' }}</td>
                  <td><app-status [value]="e.status" /></td>
                  <td>
                    <time [attr.datetime]="e.created_at" [title]="(e.created_at | date: 'd MMM y, h:mm a') ?? ''" [class.long]="overdue(e)">{{ relativeTime(e.created_at, db.now()) }}</time>
                  </td>
                  <td class="text-end">
                    @if (e.status === 'pending' && hs.hospital(e.hospital_id); as h) {
                      <a class="btn btn-quiet btn-sm btn-icon" [href]="'tel:' + h.emergency_phone" [title]="'Call hospital: ' + h.emergency_phone" [attr.aria-label]="'Call ' + h.name + ' about ' + e.reference">
                        <i class="bi bi-telephone" aria-hidden="true"></i>
                      </a>
                    }
                  </td>
                </tr>
              } @empty {
                <tr><td colspan="7"><div class="empty">
                  @if (db.emergencies().length) { <h3>No emergencies match</h3><p>Choose another status or hospital.</p> }
                  @else { <h3>No emergencies yet</h3><p>Requests appear here as soon as a patient sends one.</p> }
                </div></td></tr>
              }
            </tbody>
          </table>
        </div>
        <app-pager [pager]="pg" noun="requests" />
      </div>
    </div>
  `,
})
export class AdminEmergenciesPage {
  protected readonly db = inject(DbService);
  protected readonly hs = inject(HospitalService);
  protected readonly categoryLabel = categoryLabel;
  protected readonly relativeTime = relativeTime;

  protected readonly status = signal<Filter>('all');
  protected readonly hospital = signal('');
  protected readonly filters: { id: Filter; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'pending', label: 'Awaiting decision' },
    { id: 'accepted', label: 'Accepted' },
    { id: 'declined', label: 'Declined' },
    { id: 'cancelled', label: 'Cancelled' },
  ];

  protected readonly stats = computed(() => {
    const all = this.db.emergencies();
    const accepted = all.filter((e) => e.status === 'accepted').length;
    const declined = all.filter((e) => e.status === 'declined').length;
    const decided = accepted + declined;
    const waits = all
      .filter((e) => e.decided_at && (e.status === 'accepted' || e.status === 'declined'))
      .map((e) => (Date.parse(e.decided_at!) - Date.parse(e.created_at)) / 60_000);
    return {
      pending: all.filter((e) => e.status === 'pending').length,
      overdue: all.filter((e) => this.overdue(e)).length,
      today: all.filter((e) => day(e.created_at) === todayISO()).length,
      accepted,
      declined,
      decided,
      rate: decided ? Math.round((accepted / decided) * 100) : null,
      response: waits.length ? Math.round(waits.reduce((s, x) => s + x, 0) / waits.length) : null,
    };
  });

  /** Undecided requests first, then newest first. */
  protected readonly rows = computed(() =>
    this.db
      .emergencies()
      .filter((e) => this.status() === 'all' || e.status === this.status())
      .filter((e) => !this.hospital() || e.hospital_id === this.hospital())
      .sort((a, b) => Number(b.status === 'pending') - Number(a.status === 'pending') || b.created_at.localeCompare(a.created_at)),
  );
  protected readonly pg = new Paged(() => this.rows(), 10, () => [this.status(), this.hospital()]);

  protected overdue(e: EmergencyRequest): boolean {
    return e.status === 'pending' && minutesSince(e.created_at, this.db.now()) > OVERDUE_MIN;
  }
}
