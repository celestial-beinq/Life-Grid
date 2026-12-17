import { Component, ElementRef, HostListener, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { addDays, todayISO } from '../core/utils';

export interface DateRange { from: string; to: string; }

interface Day { iso: string; day: number; disabled: boolean; today: boolean; }
interface Month { key: string; title: string; weeks: (Day | null)[][]; }

const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

const parse = (iso: string) => new Date(iso + 'T00:00:00');
const monthStart = (iso: string) => iso.slice(0, 8) + '01';
const shiftMonth = (iso: string, n: number) => {
  const d = parse(monthStart(iso));
  d.setMonth(d.getMonth() + n);
  return todayISO(d);
};
const fmt = (iso: string, year = false) =>
  parse(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}) });

/**
 * Date-range popover: presets on the left, a two-month calendar (one on
 * narrow screens) on the right, Cancel / Apply below. The parent owns the
 * open state and positions the host; on phones the panel becomes a bottom
 * sheet with a backdrop.
 *
 *   <app-date-range [from]="a" [to]="b" [max]="today" [anchor]="btn"
 *                   (apply)="..." (closed)="..." />
 */
@Component({
  selector: 'app-date-range',
  template: `
    <div class="dr-backdrop" (click)="closed.emit()" aria-hidden="true"></div>
    <div class="dr" role="dialog" aria-label="Choose a date range" (keydown.escape)="closed.emit()">
      <div class="dr-presets" role="group" aria-label="Quick ranges">
        @for (p of presets(); track p.label) {
          <button type="button" class="dr-preset" [attr.aria-pressed]="isPreset(p)" (click)="pick(p.from, p.to)">{{ p.label }}</button>
        }
      </div>

      <div class="dr-main">
        <div class="dr-ends tabular">
          <div class="dr-end" [class.next]="!end()"><span>From</span><b>{{ start() ? fmtLong(start()!) : '—' }}</b></div>
          <i class="bi bi-arrow-right" aria-hidden="true"></i>
          <div class="dr-end" [class.next]="!!start() && !end()"><span>To</span><b>{{ end() ? fmtLong(end()!) : 'Pick a day' }}</b></div>
        </div>

        <div class="dr-cal">
          <button type="button" class="dr-nav prev" aria-label="Previous month" (click)="move(-1)">
            <i class="bi bi-chevron-left" aria-hidden="true"></i>
          </button>
          <button type="button" class="dr-nav next" aria-label="Next month" [disabled]="!canNext()" (click)="move(1)">
            <i class="bi bi-chevron-right" aria-hidden="true"></i>
          </button>

          @for (m of months(); track m.key; let first = $first) {
            <div class="dr-month" [class.dr-first]="first">
              <div class="dr-title" aria-live="polite">{{ m.title }}</div>
              <table class="dr-grid" role="grid" [attr.aria-label]="m.title">
                <thead><tr>@for (w of weekdays; track w) { <th scope="col" [attr.abbr]="w">{{ w }}</th> }</tr></thead>
                <tbody>
                  @for (week of m.weeks; track $index) {
                    <tr>
                      @for (d of week; track $index) {
                        <td>
                          @if (d) {
                            <button type="button" class="dr-day tabular"
                              [attr.data-iso]="d.iso"
                              [disabled]="d.disabled"
                              [tabindex]="d.iso === focusIso() ? 0 : -1"
                              [class.today]="d.today"
                              [class.edge]="d.iso === lo() || d.iso === hi()"
                              [class.lo]="d.iso === lo()"
                              [class.hi]="d.iso === hi()"
                              [class.mid]="inMid(d.iso)"
                              [attr.aria-pressed]="d.iso === lo() || d.iso === hi() || inMid(d.iso)"
                              [attr.aria-label]="fmtLong(d.iso)"
                              (click)="choose(d.iso)"
                              (mouseenter)="hover.set(d.iso)"
                              (focus)="focusIso.set(d.iso)"
                              (keydown)="key($event, d.iso)">{{ d.day }}</button>
                          }
                        </td>
                      }
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </div>

        <div class="dr-foot">
          <span class="dr-sum tabular">{{ summary() }}</span>
          <button type="button" class="btn btn-sm btn-quiet" (click)="closed.emit()">Cancel</button>
          <button type="button" class="btn btn-sm btn-primary" [disabled]="!start()" (click)="done()">Apply</button>
        </div>
      </div>
    </div>
  `,
  styles: `
    :host { position: absolute; top: calc(100% + 8px); right: 0; z-index: 30; }
    .dr {
      display: flex; background: var(--paper); border: 1px solid var(--line); border-radius: var(--radius-lg);
      box-shadow: var(--shadow-pop); animation: dr-in var(--dur-fast, .15s) var(--ease, ease-out);
    }
    @keyframes dr-in { from { opacity: 0; transform: translateY(-4px); } }
    @media (prefers-reduced-motion: reduce) { .dr { animation: none; } }
    .dr-backdrop { display: none; }

    .dr-presets { display: flex; flex-direction: column; gap: 2px; padding: .75rem; border-right: 1px solid var(--line); min-width: 148px; }
    .dr-preset {
      text-align: left; border: 0; background: transparent; color: var(--ink-2); font-size: var(--text-secondary);
      padding: .45rem .65rem; border-radius: 8px; white-space: nowrap;
    }
    .dr-preset:hover { background: var(--wash); color: var(--ink); }
    .dr-preset[aria-pressed='true'] { background: var(--blue-tint); color: var(--blue); font-weight: 500; }

    .dr-main { display: flex; flex-direction: column; min-width: 0; }
    .dr-ends { display: flex; align-items: center; gap: .75rem; padding: .875rem 1rem; border-bottom: 1px solid var(--line); }
    .dr-ends > i { color: var(--ink-3); }
    .dr-end { flex: 1 1 0; min-width: 0; padding: .4rem .7rem; border: 1px solid var(--line); border-radius: 8px; }
    .dr-end.next { border-color: var(--blue); box-shadow: 0 0 0 3px var(--blue-tint); }
    .dr-end span { display: block; font-size: var(--text-meta); color: var(--ink-3); line-height: 1.2; }
    .dr-end b { display: block; font-weight: 500; color: var(--ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

    .dr-cal { position: relative; display: flex; gap: 1.5rem; padding: .875rem 1rem .5rem; }
    .dr-nav {
      position: absolute; top: .7rem; width: 30px; height: 30px; display: grid; place-items: center;
      border: 1px solid var(--line); border-radius: 8px; background: var(--paper); color: var(--ink-2);
    }
    .dr-nav:hover:not(:disabled) { background: var(--wash); color: var(--ink); }
    .dr-nav:disabled { opacity: .35; }
    .dr-nav.prev { left: 1rem; }
    .dr-nav.next { right: 1rem; }
    .dr-title { text-align: center; font-weight: 500; line-height: 30px; margin-bottom: .4rem; }

    .dr-grid { border-collapse: separate; border-spacing: 0 2px; }
    .dr-grid th { width: 36px; text-align: center; font-size: var(--text-meta); font-weight: 400; color: var(--ink-3); padding-bottom: .25rem; }
    .dr-grid td { padding: 0; }
    .dr-day {
      position: relative; width: 36px; height: 34px; border: 0; background: transparent; color: var(--ink);
      font-size: var(--text-secondary); border-radius: 8px;
    }
    .dr-day:hover:not(:disabled):not(.edge) { background: var(--wash); }
    .dr-day:disabled { color: var(--ink-3); opacity: .45; cursor: not-allowed; }
    .dr-day.today::after {
      content: ''; position: absolute; left: 50%; bottom: 4px; width: 4px; height: 4px; margin-left: -2px;
      border-radius: 50%; background: var(--blue);
    }
    .dr-day.mid { background: var(--blue-tint); color: var(--blue); border-radius: 0; }
    .dr-day.edge { background: var(--blue); color: #fff; font-weight: 500; }
    .dr-day.edge.today::after { background: #fff; }
    .dr-day.lo:not(.hi) { border-radius: 8px 0 0 8px; }
    .dr-day.hi:not(.lo) { border-radius: 0 8px 8px 0; }

    .dr-foot { display: flex; align-items: center; gap: .5rem; padding: .75rem 1rem; border-top: 1px solid var(--line); margin-top: auto; }
    .dr-sum { margin-right: auto; font-size: var(--text-meta); color: var(--ink-2); white-space: nowrap; }

    @media (max-width: 767.98px) {
      .dr-month.dr-first { display: none; }
    }
    @media (max-width: 575.98px) {
      :host { position: fixed; inset: auto 0 0 0; top: auto; z-index: 1060; }
      .dr-backdrop { display: block; position: fixed; inset: 0; background: rgba(14, 26, 58, .35); }
      .dr {
        position: relative; flex-direction: column; border-radius: var(--radius-lg) var(--radius-lg) 0 0;
        max-height: 92dvh; overflow-y: auto; padding-bottom: env(safe-area-inset-bottom);
      }
      .dr-presets { flex-direction: row; overflow-x: auto; border-right: 0; border-bottom: 1px solid var(--line); scrollbar-width: none; }
      .dr-preset { flex: 0 0 auto; border: 1px solid var(--line); }
      .dr-cal { justify-content: center; }
      .dr-grid th, .dr-day { width: 42px; }
      .dr-day { height: 40px; }
      .dr-foot .btn { min-height: 40px; padding-inline: 1rem; }
    }
  `,
})
export class DateRangeComponent implements OnInit {
  readonly from = input.required<string>();
  readonly to = input.required<string>();
  /** Last selectable day (inclusive). Defaults to today. */
  readonly max = input<string>(todayISO());
  /** The button that opens the popover; clicks on it don't count as "outside". */
  readonly anchor = input<HTMLElement | null>(null);

  readonly apply = output<DateRange>();
  readonly closed = output<void>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly weekdays = WEEKDAYS;
  protected readonly start = signal<string | null>(null);
  protected readonly end = signal<string | null>(null);
  protected readonly hover = signal<string | null>(null);
  protected readonly focusIso = signal('');
  /** First day of the right-hand (latest) month on show. */
  protected readonly view = signal('');

  ngOnInit(): void {
    this.start.set(this.from());
    this.end.set(this.to());
    this.focusIso.set(this.to());
    this.view.set(monthStart(this.to()));
    setTimeout(() => this.focusDay(this.to()));
  }

  protected readonly presets = computed(() => {
    const t = this.max();
    const ms = monthStart(t);
    const lastMs = shiftMonth(t, -1);
    return [
      { label: 'Today', from: t, to: t },
      { label: 'Yesterday', from: addDays(t, -1), to: addDays(t, -1) },
      { label: 'Last 7 days', from: addDays(t, -6), to: t },
      { label: 'Last 14 days', from: addDays(t, -13), to: t },
      { label: 'Last 30 days', from: addDays(t, -29), to: t },
      { label: 'This month', from: ms, to: t },
      { label: 'Last month', from: lastMs, to: addDays(ms, -1) },
    ];
  });

  protected isPreset(p: DateRange): boolean {
    return this.start() === p.from && this.end() === p.to;
  }

  /** Ordered ends, using the hovered day as a provisional end while picking. */
  protected readonly lo = computed(() => this.ends()[0]);
  protected readonly hi = computed(() => this.ends()[1]);
  private readonly ends = computed<[string | null, string | null]>(() => {
    const s = this.start();
    const e = this.end() ?? (s ? this.hover() : null);
    if (!s) return [null, null];
    if (!e) return [s, s];
    return s <= e ? [s, e] : [e, s];
  });

  protected inMid(iso: string): boolean {
    const lo = this.lo(), hi = this.hi();
    return !!lo && !!hi && iso > lo && iso < hi;
  }

  protected readonly months = computed<Month[]>(() => {
    const right = this.view();
    if (!right) return [];
    return [shiftMonth(right, -1), right].map((ms) => this.buildMonth(ms));
  });

  private buildMonth(ms: string): Month {
    const first = parse(ms);
    const max = this.max();
    const today = todayISO();
    const lead = (first.getDay() + 6) % 7; // Monday-first
    const daysIn = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    const cells: (Day | null)[] = Array.from({ length: lead }, () => null);
    for (let n = 1; n <= daysIn; n++) {
      const iso = ms.slice(0, 8) + String(n).padStart(2, '0');
      cells.push({ iso, day: n, disabled: iso > max, today: iso === today });
    }
    while (cells.length % 7) cells.push(null);
    const weeks: (Day | null)[][] = [];
    for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
    return {
      key: ms,
      title: first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }),
      weeks,
    };
  }

  protected readonly canNext = computed(() => this.view() < monthStart(this.max()));

  protected move(n: number): void {
    const next = shiftMonth(this.view(), n);
    if (next > monthStart(this.max())) return;
    this.view.set(next);
  }

  protected readonly summary = computed(() => {
    const s = this.start(), e = this.end();
    if (!s) return 'Pick a start day';
    if (!e) return 'Now pick an end day';
    const [a, b] = s <= e ? [s, e] : [e, s];
    const n = Math.round((parse(b).getTime() - parse(a).getTime()) / 86_400_000) + 1;
    return `${n} ${n === 1 ? 'day' : 'days'}`;
  });

  protected fmtLong(iso: string): string {
    return fmt(iso, true);
  }

  /** First click sets the start; the second sets the end (either order). */
  protected choose(iso: string): void {
    const s = this.start(), e = this.end();
    if (!s || e) {
      this.start.set(iso);
      this.end.set(null);
    } else if (iso < s) {
      this.end.set(s);
      this.start.set(iso);
    } else {
      this.end.set(iso);
    }
    this.focusIso.set(iso);
  }

  protected pick(from: string, to: string): void {
    this.start.set(from);
    this.end.set(to);
    this.hover.set(null);
    this.focusIso.set(to);
    this.view.set(monthStart(to));
  }

  protected done(): void {
    const s = this.start();
    if (!s) return;
    const e = this.end() ?? s;
    this.apply.emit(s <= e ? { from: s, to: e } : { from: e, to: s });
  }

  /** Arrow keys walk the days; PageUp/PageDown jump a month. */
  protected key(ev: KeyboardEvent, iso: string): void {
    const steps: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    let next: string | null = null;
    if (ev.key in steps) next = addDays(iso, steps[ev.key]);
    else if (ev.key === 'Home') next = addDays(iso, -((parse(iso).getDay() + 6) % 7));
    else if (ev.key === 'End') next = addDays(iso, 6 - ((parse(iso).getDay() + 6) % 7));
    else if (ev.key === 'PageUp' || ev.key === 'PageDown') {
      const d = parse(iso);
      d.setMonth(d.getMonth() + (ev.key === 'PageUp' ? -1 : 1));
      next = todayISO(d);
    }
    if (!next) return;
    ev.preventDefault();
    if (next > this.max()) next = this.max();
    const ms = monthStart(next);
    if (ms > this.view()) this.view.set(ms);
    else if (ms < this.firstVisible()) this.view.set(this.oneMonth() ? ms : shiftMonth(ms, 1));
    this.focusIso.set(next);
    if (this.start() && !this.end()) this.hover.set(next);
    setTimeout(() => this.focusDay(next!));
  }

  /** Below 768px only the right-hand month is shown. */
  private oneMonth(): boolean {
    return typeof matchMedia === 'function' && matchMedia('(max-width: 767.98px)').matches;
  }

  private firstVisible(): string {
    return this.oneMonth() ? this.view() : shiftMonth(this.view(), -1);
  }

  private focusDay(iso: string): void {
    const el = this.host.nativeElement.querySelector<HTMLButtonElement>(`.dr-day[data-iso="${iso}"]`);
    // On narrow screens the left month is hidden; fall back to any visible day.
    if (el && el.offsetParent !== null) el.focus();
    else this.host.nativeElement.querySelector<HTMLButtonElement>('.dr-day[tabindex="0"], .dr-day:not(:disabled)')?.focus();
  }

  @HostListener('document:pointerdown', ['$event'])
  protected outside(ev: PointerEvent): void {
    const t = ev.target as Node;
    if (this.host.nativeElement.contains(t) || this.anchor()?.contains(t)) return;
    this.closed.emit();
  }

  @HostListener('mouseleave')
  protected leave(): void {
    this.hover.set(null);
  }
}
