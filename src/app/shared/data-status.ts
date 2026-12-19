import { Component, inject, signal } from '@angular/core';
import { DbService } from '../core/services/db.service';

/** A strip at the top of every page while live data can't be loaded, saying why. */
@Component({
  selector: 'app-data-status',
  template: `
    @if (db.loadError(); as why) {
      <div class="data-status" role="alert">
        <i class="bi bi-cloud-slash" aria-hidden="true"></i>
        <span>{{ why }}</span>
        <button type="button" class="btn btn-sm data-status-retry" [disabled]="busy()" (click)="retry()">
          {{ busy() ? 'Trying…' : 'Try again' }}
        </button>
      </div>
    }
  `,
  styles: `
    .data-status { position: sticky; top: 0; z-index: 1090; display: flex; align-items: center; gap: 0.625rem;
      padding: 0.5rem 1rem; background: var(--amber-tint); color: var(--amber); border-bottom: 1px solid var(--amber-mark);
      font-size: var(--text-secondary); line-height: 1.4; }
    .data-status span { flex: 1; min-width: 0; }
    .data-status-retry { flex: none; color: var(--amber); border: 1px solid var(--amber-mark); background: transparent; }
    .data-status-retry:hover:not(:disabled) { background: #fff; color: var(--amber); }
  `,
})
export class DataStatusComponent {
  protected readonly db = inject(DbService);
  protected readonly busy = signal(false);

  protected async retry(): Promise<void> {
    this.busy.set(true);
    await this.db.refresh().catch(() => undefined);
    this.busy.set(false);
  }
}
