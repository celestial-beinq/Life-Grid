import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DbService } from '../../core/services/db.service';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { ROLE_LABEL, UserRole } from '../../core/models';
import { todayISO } from '../../core/utils';
import { ConfirmDialogComponent } from '../../shared/confirm-dialog';

/** Pattern 4 — Dashboard: platform health at a glance. */
@Component({
  selector: 'app-admin-overview',
  imports: [RouterLink, ConfirmDialogComponent],
  template: `
    <div class="page">
      <div class="page-head">
        <div>
          <h1>Platform overview</h1>
          <p>All registered hospitals on Life-Grid.</p>
        </div>
        @if (!db.remote) {
          <div class="page-actions">
            <button type="button" class="btn btn-quiet" (click)="confirmReset.set(true)">
              <i class="bi bi-arrow-counterclockwise" aria-hidden="true"></i> Reset demo data
            </button>
          </div>
        }
      </div>

      <div class="panel metric-grid mb-4">
        <div class="metric"><p class="metric-label">Hospitals</p><p class="metric-value">{{ db.hospitals().length }}</p><p class="metric-note">{{ intakeOn() }} taking emergencies</p></div>
        <div class="metric"><p class="metric-label">Visits today</p><p class="metric-value">{{ visitsToday() }}</p><p class="metric-note">Checked-in tokens</p></div>
        <div class="metric"><p class="metric-label">Emergencies today</p><p class="metric-value">{{ emToday().total }}</p><p class="metric-note">{{ emToday().pending }} awaiting a decision</p></div>
        <div class="metric"><p class="metric-label">Accounts</p><p class="metric-value">{{ db.profiles().length }}</p><p class="metric-note">{{ roleCount('patient') }} patients</p></div>
      </div>

      <div class="row g-4">
        <section class="col-lg-7" aria-labelledby="cap-h">
          <div class="panel">
            <div class="panel-head"><h2 id="cap-h">Emergency capacity right now</h2><a routerLink="/admin/hospitals" class="text-small">All hospitals</a></div>
            <ul class="cap">
              @for (h of capacity(); track h.id) {
                <li>
                  <span class="cap-name">
                    {{ h.name }}
                    <span class="text-meta d-block" [class.off]="!h.is_intake_active">{{ h.is_intake_active ? h.beds_available + ' of ' + h.beds_total + ' beds free, ' + h.icu_available + ' ICU' : 'Intake paused' }}</span>
                  </span>
                  <span class="cap-track" aria-hidden="true"><span class="cap-bar" [style.width.%]="h.used"></span></span>
                  <span class="cap-pct tabular">{{ h.used }}% full</span>
                </li>
              }
            </ul>
          </div>
        </section>
        <section class="col-lg-5" aria-labelledby="roles-h">
          <div class="panel">
            <div class="panel-head"><h2 id="roles-h">Accounts by role</h2><a routerLink="/admin/users" class="text-small">Manage users</a></div>
            <dl class="facts panel-pad">
              @for (r of roles; track r) { <dt>{{ label[r] }}</dt><dd class="tabular">{{ roleCount(r) }}</dd> }
            </dl>
          </div>
        </section>
      </div>
    </div>

    @if (confirmReset()) {
      <app-confirm-dialog title="Reset all demo data?"
        body="Every booking, queue token, emergency request and account created during testing will be replaced with the original sample data. Everyone will stay signed in."
        confirmLabel="Reset demo data" cancelLabel="Keep current data" [danger]="true"
        (confirm)="reset()" (cancel)="confirmReset.set(false)" />
    }
  `,
  styles: `
    .cap { list-style: none; margin: 0; padding: 0; }
    .cap li { display: grid; grid-template-columns: minmax(0, 1.4fr) 1fr 4.5rem; gap: 1rem; align-items: center; padding: .75rem 1.25rem; border-bottom: 1px solid var(--border); font-size: var(--text-secondary); }
    .cap li:last-child { border-bottom: 0; }
    .cap-name { font-weight: 500; min-width: 0; }
    .off { color: var(--emergency) !important; }
    .cap-track { height: 10px; border-left: 1px solid var(--border-strong); }
    .cap-bar { display: block; height: 100%; background: var(--teal); border-radius: 0 3px 3px 0; min-width: 2px; }
    .cap-pct { text-align: right; color: var(--ink-2); }
  `,
})
export class AdminOverviewPage {
  protected readonly db = inject(DbService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);

  protected readonly confirmReset = signal(false);
  protected readonly roles: UserRole[] = ['patient', 'doctor', 'hospital_admin', 'system_admin'];
  protected readonly label = ROLE_LABEL;

  protected readonly intakeOn = computed(() => this.db.hospitals().filter((h) => h.is_intake_active).length);
  protected readonly visitsToday = computed(() => this.db.queues().filter((q) => q.queue_date === todayISO()).length);
  protected readonly emToday = computed(() => {
    const t = this.db.emergencies().filter((e) => e.created_at.slice(0, 10) === todayISO());
    return { total: t.length, pending: t.filter((e) => e.status === 'pending').length };
  });
  protected readonly capacity = computed(() =>
    this.db
      .hospitals()
      .map((h) => ({ ...h, used: h.beds_total ? Math.round(((h.beds_total - h.beds_available) / h.beds_total) * 100) : 0 }))
      .sort((a, b) => b.used - a.used),
  );

  protected roleCount(r: UserRole): number {
    return this.db.profiles().filter((p) => p.role === r).length;
  }

  protected reset(): void {
    this.db.reset();
    this.confirmReset.set(false);
    this.toast.show('Demo data reset.', 'success');
  }
}
