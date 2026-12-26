import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { DbService } from '../../core/services/db.service';
import { HospitalService, fullName } from '../../core/services/hospital.service';
import { AuditEntry, ROLE_LABEL } from '../../core/models';

type Scope = 'all' | AuditEntry['entity'];

/** Pattern 10 — Activity feed: a time-ordered record of who did what. */
@Component({
  selector: 'app-audit-log',
  imports: [DatePipe],
  template: `
    <div class="page page-narrow">
      <div class="page-head">
        <div>
          <h1>Audit log</h1>
          <p>Every booking, triage decision, setting change and account change, newest first.</p>
        </div>
      </div>

      <div class="seg mb-3" role="group" aria-label="Show">
        @for (s of scopes; track s.id) {
          <button type="button" [attr.aria-pressed]="scope() === s.id" (click)="scope.set(s.id)">{{ s.label }}</button>
        }
      </div>

      <div class="panel">
        <ol class="feed">
          @for (group of grouped(); track group.day) {
            <li class="day">{{ group.day | date: 'EEEE d MMMM' }}</li>
            @for (a of group.items; track a.id) {
              <li class="item">
                <span class="ico" [class]="'ico ico-' + a.entity" aria-hidden="true"><i [class]="'bi ' + icon(a.entity)"></i></span>
                <span class="body">
                  <span><strong>{{ actor(a.actor_id) }}</strong> {{ a.action.toLowerCase() }}</span>
                  <span class="text-meta">{{ a.detail }}</span>
                </span>
                <time class="text-meta tabular" [attr.datetime]="a.created_at">{{ a.created_at | date: 'h:mm a' }}</time>
              </li>
            }
          } @empty {
            <li class="empty"><h3>No activity yet</h3><p>Actions taken in the app are recorded here.</p></li>
          }
        </ol>
      </div>
    </div>
  `,
  styles: `
    .feed { list-style: none; margin: 0; padding: 0; }
    .day { padding: .5rem 1.25rem; background: var(--surface-sunk); font-size: var(--text-meta); color: var(--ink-3); border-bottom: 1px solid var(--border); }
    .item { display: grid; grid-template-columns: 32px 1fr auto; gap: .875rem; align-items: start; padding: .875rem 1.25rem; border-bottom: 1px solid var(--border); font-size: var(--text-secondary); }
    .item:last-child { border-bottom: 0; }
    .body { display: flex; flex-direction: column; }
    .body strong { font-weight: 500; }
    .ico { width: 32px; height: 32px; border-radius: 50%; display: grid; place-items: center; background: var(--surface-sunk); color: var(--ink-2); }
    .ico-emergency { background: var(--emergency-tint); color: var(--emergency); }
    .ico-queue, .ico-appointment { background: var(--pine-tint); color: var(--pine); }
  `,
})
export class AuditLogPage {
  private readonly db = inject(DbService);
  private readonly hs = inject(HospitalService);
  protected readonly scope = signal<Scope>('all');
  protected readonly scopes: { id: Scope; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'emergency', label: 'Emergencies' },
    { id: 'appointment', label: 'Appointments' },
    { id: 'queue', label: 'Queue' },
    { id: 'hospital', label: 'Hospitals' },
    { id: 'profile', label: 'Accounts' },
  ];

  protected readonly grouped = computed(() => {
    const items = this.db.audit().filter((a) => this.scope() === 'all' || a.entity === this.scope());
    const map = new Map<string, AuditEntry[]>();
    for (const a of items) {
      const day = a.created_at.slice(0, 10);
      map.set(day, [...(map.get(day) ?? []), a]);
    }
    return [...map.entries()].map(([day, list]) => ({ day, items: list }));
  });

  protected actor(id: string): string {
    const p = this.hs.profile(id);
    return p ? `${fullName(p)} (${ROLE_LABEL[p.role].toLowerCase()})` : 'System';
  }

  protected icon(e: AuditEntry['entity']): string {
    return { appointment: 'bi-calendar3', emergency: 'bi-heart-pulse', queue: 'bi-people', hospital: 'bi-hospital', profile: 'bi-person', system: 'bi-gear' }[e];
  }
}
