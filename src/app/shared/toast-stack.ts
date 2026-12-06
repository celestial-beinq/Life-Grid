import { Component, inject } from '@angular/core';
import { ToastService } from '../core/services/toast.service';

@Component({
  selector: 'app-toast-stack',
  template: `
    <div class="toast-stack" role="status" aria-live="polite">
      @for (t of toasts.toasts(); track t.id) {
        <div class="toast-item" [class.toast-success]="t.tone === 'success'" [class.toast-danger]="t.tone === 'danger'">
          <i class="bi" [class.bi-check-circle-fill]="t.tone === 'success'" [class.bi-exclamation-circle-fill]="t.tone === 'danger'"
             [class.bi-info-circle-fill]="t.tone === 'default'" aria-hidden="true"></i>
          <span>{{ t.text }}</span>
          <button type="button" class="btn btn-sm btn-icon btn-ghost ms-auto" aria-label="Dismiss" (click)="toasts.dismiss(t.id)">
            <i class="bi bi-x-lg" aria-hidden="true"></i>
          </button>
        </div>
      }
    </div>
  `,
  styles: `
    .toast-stack { position: fixed; bottom: 1rem; right: 1rem; left: 1rem; z-index: 1100; display: flex; flex-direction: column; align-items: flex-end; gap: 0.5rem; pointer-events: none; }
    .toast-item { pointer-events: auto; display: flex; align-items: center; gap: 0.625rem; max-width: 420px; width: 100%;
      background: var(--surface-ink); color: var(--ink-on-dark); padding: 0.7rem 0.65rem 0.7rem 1.15rem; border-radius: 999px;
      font-size: var(--text-secondary); box-shadow: 0 12px 32px rgba(20,20,22,.24); animation: rise-in var(--dur) var(--ease); }
    .toast-item .btn-ghost { --bs-btn-color: var(--ink-on-dark-2); --bs-btn-hover-color: #fff; --bs-btn-hover-bg: rgba(255,255,255,.08); }
    .toast-success i:first-child { color: var(--pink); }
    .toast-danger i:first-child { color: #fda4af; }
  `,
})
export class ToastStackComponent {
  protected readonly toasts = inject(ToastService);
}
