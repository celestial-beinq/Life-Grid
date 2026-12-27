import { Component, Signal, WritableSignal, computed, effect, input, signal, untracked } from '@angular/core';

/**
 * Page state for a table: wrap any row source and read `rows()` for the
 * current page. The page is clamped, so live data that shrinks never leaves
 * the table on an empty page.
 */
export class Paged<T> {
  readonly page: WritableSignal<number> = signal(0);
  readonly total: Signal<number>;
  readonly pages: Signal<number>;
  readonly current: Signal<number>;
  readonly rows: Signal<T[]>;
  /** Rows per page; change it with setSize(). */
  readonly size: WritableSignal<number>;

  /**
   * @param resetOn optional filters/search to watch; when any of them change the table returns to page 1.
   *   Create the Paged in a component field so this runs in an injection context.
   */
  constructor(
    source: () => T[],
    size = 10,
    resetOn?: () => unknown,
  ) {
    this.size = signal(size);
    if (resetOn) {
      effect(() => {
        resetOn();
        untracked(() => this.page.set(0));
      });
    }
    this.total = computed(() => source().length);
    this.pages = computed(() => Math.max(1, Math.ceil(this.total() / this.size())));
    this.current = computed(() => Math.min(this.page(), this.pages() - 1));
    this.rows = computed(() => {
      const start = this.current() * this.size();
      return source().slice(start, start + this.size());
    });
  }

  go(p: number): void {
    this.page.set(Math.max(0, Math.min(p, this.pages() - 1)));
  }

  /** Change rows per page, keeping the first visible row on screen. */
  setSize(n: number): void {
    const first = this.current() * this.size();
    this.size.set(n);
    this.page.set(Math.floor(first / n));
  }

  reset(): void {
    this.page.set(0);
  }
}

/** Table footer: rows-per-page choice, "1–10 of 17", previous/next and page numbers. */
@Component({
  selector: 'app-pager',
  template: `
    @let p = pager();
    @if (p.total() > 0) {
      <div class="pager">
        <div class="left">
          @if (always() || p.total() > sizes()[0]) {
            <div class="per" role="group" aria-label="Rows per page">
              <span class="per-label" aria-hidden="true">Rows</span>
              @for (n of sizes(); track n) {
                <button type="button" class="per-btn" [attr.aria-pressed]="p.size() === n" (click)="p.setSize(n)"
                        [attr.aria-label]="'Show ' + n + ' rows per page'">{{ n }}</button>
              }
            </div>
          }
          <p class="range" aria-live="polite">
            <span class="mono">{{ from() }}–{{ to() }}</span> of <span class="mono">{{ p.total() }}</span> {{ noun() }}
          </p>
        </div>
        @if (always() || p.pages() > 1) {
          <nav class="nums" [attr.aria-label]="noun() + ' pages'">
            <button type="button" class="step" (click)="p.go(p.current() - 1)" [disabled]="p.current() === 0" aria-label="Previous page">
              <i class="bi bi-chevron-left" aria-hidden="true"></i>
            </button>
            @for (n of numbers(); track $index) {
              @if (n === null) {
                <span class="gap" aria-hidden="true">…</span>
              } @else {
                <button type="button" class="num" [class.on]="n === p.current()" (click)="p.go(n)"
                        [attr.aria-current]="n === p.current() ? 'page' : null" [attr.aria-label]="'Page ' + (n + 1)">{{ n + 1 }}</button>
              }
            }
            <button type="button" class="step" (click)="p.go(p.current() + 1)" [disabled]="p.current() >= p.pages() - 1" aria-label="Next page">
              <i class="bi bi-chevron-right" aria-hidden="true"></i>
            </button>
          </nav>
        }
      </div>
    }
  `,
  styles: `
    .pager {
      display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; flex-wrap: wrap;
      padding: 0.6rem 0.85rem 0.6rem 1.1rem; border-top: 1px solid var(--line);
    }
    .left { display: flex; align-items: center; gap: 1rem; flex-wrap: wrap; }
    .per { display: inline-flex; align-items: center; gap: 2px; padding: 2px; border: 1px solid var(--line); border-radius: var(--radius, 7px); background: var(--paper); }
    .per-label { padding: 0 0.45rem 0 0.4rem; font-size: var(--text-meta); color: var(--ink-3); }
    .per .per-btn { min-width: 28px; height: 26px; padding: 0 0.4rem; border-radius: var(--radius-xs, 5px); }
    .per .per-btn[aria-pressed='true'] { background: var(--blue-tint); color: var(--blue); }
    .range { margin: 0; font-size: var(--text-meta); color: var(--ink-3); white-space: nowrap; }
    .range .mono { color: var(--ink); font-family: var(--font-mono); }
    .nums { display: flex; align-items: center; gap: 4px; }
    button {
      min-width: 30px; height: 30px; padding: 0 0.45rem;
      display: inline-grid; place-items: center;
      border: 1px solid transparent; border-radius: var(--radius-sm, 6px);
      background: transparent; color: var(--ink-2);
      font: inherit; font-family: var(--font-mono); font-size: 0.78rem; cursor: pointer;
    }
    button:hover:not(:disabled):not(.on) { background: var(--wash); color: var(--ink); }
    .step { border-color: var(--line); background: var(--paper); font-size: 0.75rem; }
    .step:disabled { opacity: 0.4; cursor: default; }
    .num.on { background: var(--blue); color: #fff; }
    .gap { min-width: 20px; text-align: center; color: var(--ink-3); font-size: 0.8rem; }
  `,
})
export class PagerComponent {
  readonly pager = input.required<Paged<unknown>>();
  readonly noun = input('rows');
  /** Rows-per-page choices. Hidden when everything fits on the smallest one. */
  readonly sizes = input<number[]>([10, 25, 50]);
  /** Keep the controls on screen even when everything fits on one page. */
  readonly always = input(false);

  protected readonly from = computed(() => this.pager().current() * this.pager().size() + 1);
  protected readonly to = computed(() => Math.min(this.pager().total(), (this.pager().current() + 1) * this.pager().size()));

  /** Page indexes to show; null marks a gap. Always first, last and the neighbours of the current page. */
  protected readonly numbers = computed<(number | null)[]>(() => {
    const total = this.pager().pages();
    const cur = this.pager().current();
    if (total <= 7) return Array.from({ length: total }, (_, i) => i);
    const keep = new Set([0, total - 1, cur - 1, cur, cur + 1].filter((i) => i >= 0 && i < total));
    if (cur <= 2) [1, 2, 3].forEach((i) => keep.add(i));
    if (cur >= total - 3) [total - 4, total - 3, total - 2].forEach((i) => keep.add(i));
    const sorted = [...keep].sort((a, b) => a - b);
    const out: (number | null)[] = [];
    sorted.forEach((n, i) => {
      if (i && n - sorted[i - 1] > 1) out.push(null);
      out.push(n);
    });
    return out;
  });
}
