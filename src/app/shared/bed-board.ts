import { Component, ElementRef, OnDestroy, PLATFORM_ID, afterNextRender, computed, inject, input, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Hospital } from '../core/models';

interface Row {
  id: string;
  name: string;
  paused: boolean;
  pct: number;
  cells: ('occ' | 'icu' | 'free' | 'paused')[];
}

const CELLS = 16;

/**
 * Live bed board: one row per hospital, each square a share of its beds.
 * Blue = occupied, light blue = ICU bed free, white = bed free,
 * amber = the whole row when a hospital has paused emergency intake. Numbers come straight from
 * the capacity each triage desk updates.
 */
@Component({
  selector: 'app-bed-board',
  template: `
    <div class="bb">
      <div class="bb-head">
        <div>
          <h3>{{ title() }}</h3>
          <p class="mono">{{ subtitle() }}</p>
        </div>
        <span class="live-pill">Live</span>
      </div>

      <div class="bb-stats">
        <div class="st"><span>Occupied</span><b class="mono">{{ totals().occupied }} <small>/ {{ totals().total }}</small></b></div>
        <div class="st st-on"><span>Beds free</span><b class="mono">{{ totals().free }}</b></div>
        <div class="st"><span>ICU free</span><b class="mono">{{ totals().icu }}</b></div>
        @if (extraLabel()) {
          <div class="st"><span>{{ extraLabel() }}</span><b class="mono">{{ extraValue() }}</b></div>
        }
      </div>

      <div class="bb-rows" role="table" aria-label="Beds by hospital">
        @for (r of rows(); track r.id; let ri = $index) {
          <div class="bb-row" role="row" [style.--r]="ri">
            <span class="bb-name" role="rowheader">{{ r.name }}</span>
            <span class="bb-cells" role="cell" [attr.aria-label]="r.paused ? 'Emergency intake paused' : r.pct + '% occupied'">
              @for (c of r.cells; track $index) { <i [class]="'c c-' + c" [style.--i]="$index"></i> }
            </span>
            <span class="bb-pct mono" role="cell">{{ r.paused ? 'Paused' : shownPct(r.pct) + '%' }}</span>
          </div>
        }
      </div>

      <ul class="bb-legend" aria-label="Legend">
        <li><i class="c c-occ"></i> Occupied</li>
        <li><i class="c c-icu"></i> ICU bed free</li>
        <li><i class="c c-paused"></i> Intake paused</li>
        <li><i class="c c-free"></i> Free</li>
      </ul>
    </div>
  `,
  styles: `
    :host { display: block; }
    .bb { background: var(--paper); border-radius: var(--radius-lg); box-shadow: var(--shadow-card); padding: 1.25rem 1.35rem 1.1rem; }
    .bb-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; }
    .bb-head h3 { font-size: 1.05rem; font-weight: 500; margin: 0; letter-spacing: -0.02em; }
    .bb-head p { font-size: 0.74rem; color: var(--ink-3); margin: 0.15rem 0 0; }
    .bb-stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); gap: 0.6rem; margin: 1rem 0 1.1rem; }
    .st { background: var(--wash); border-radius: var(--radius); padding: 0.65rem 0.8rem; display: flex; flex-direction: column; gap: 0.2rem; min-width: 0; }
    .st span { font-size: 0.74rem; color: var(--ink-3); }
    .st b { font-size: 1.4rem; font-weight: 500; letter-spacing: -0.04em; color: var(--ink); }
    .st small { font-size: 0.85rem; color: var(--ink-3); }
    .st-on { background: var(--blue-tint); }
    .st-on span, .st-on b { color: var(--blue); }
    .bb-rows { display: grid; gap: 7px; }
    .bb-row { display: grid; grid-template-columns: minmax(0, 9.5rem) minmax(0, 1fr) 3.2rem; align-items: center; gap: 0.75rem; }
    .bb-name { font-size: 0.8rem; color: var(--ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .bb-cells { display: grid; grid-template-columns: repeat(${CELLS}, minmax(0, 1fr)); gap: 5px; }
    .bb-pct { font-size: 0.74rem; color: var(--ink-3); text-align: right; }
    .c {
      display: block; aspect-ratio: 1; border-radius: 4px;
      transition: background-color 400ms ease-out, box-shadow 400ms ease-out;
    }
    /* Fill-in: armed by script (so server-rendered and reduced-motion boards
       show at once), played when the board scrolls into view. Rows go top to
       bottom, squares left to right, like beds filling up. */
    :host(.armed) .bb-cells .c { opacity: 0; transform: scale(0.4); }
    :host(.armed.in) .bb-cells .c {
      animation: bb-cell 1200ms cubic-bezier(0.16, 1, 0.3, 1) both;
      animation-delay: calc(500ms + var(--r, 0) * 220ms + var(--i, 0) * 90ms);
    }
    @keyframes bb-cell {
      from { opacity: 0; transform: scale(0.4); }
      to { opacity: 1; transform: none; }
    }
    @media (prefers-reduced-motion: reduce) {
      :host(.armed) .bb-cells .c { opacity: 1; transform: none; animation: none; }
    }
    .c-occ { background: var(--blue); }
    .c-icu { background: var(--blue-soft); }
    .c-free { background: var(--paper); box-shadow: inset 0 0 0 1px var(--line-strong); }
    .c-paused { background: var(--amber-mark); }
    .bb-legend { display: flex; flex-wrap: wrap; gap: 0.4rem 1.1rem; list-style: none; margin: 1rem 0 0; padding: 0.85rem 0 0; border-top: 1px solid var(--line); font-size: 0.74rem; color: var(--ink-2); }
    .bb-legend li { display: inline-flex; align-items: center; gap: 0.4rem; }
    .bb-legend .c { width: 10px; height: 10px; border-radius: 3px; }
    @media (max-width: 575.98px) {
      .bb { padding: 1rem; }
      .bb-row { grid-template-columns: minmax(0, 1fr) 2.8rem; }
      .bb-name { grid-column: 1 / -1; }
      .bb-cells { gap: 3px; }
    }
  `,
})
export class BedBoardComponent implements OnDestroy {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private io?: IntersectionObserver;
  private raf = 0;
  /** 0 → 1 while the percentages count up; 1 when idle or without animation. */
  private readonly progress = signal(1);

  constructor() {
    afterNextRender(() => {
      if (!this.browser || typeof IntersectionObserver === 'undefined') return;
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const el = this.host.nativeElement;
      el.classList.add('armed');
      this.progress.set(0);
      // Plays as the board scrolls into view; resets when it drops back below
      // the screen, so it plays again on the way down.
      this.io = new IntersectionObserver((entries) => {
        const e = entries[entries.length - 1];
        if (e.isIntersecting) {
          if (el.classList.contains('in')) return;
          el.classList.add('in');
          this.countUp();
        } else if (e.boundingClientRect.top >= (e.rootBounds?.bottom ?? innerHeight)) {
          el.classList.remove('in');
          cancelAnimationFrame(this.raf);
          this.progress.set(0);
        }
      }, { rootMargin: '0px 0px -12% 0px', threshold: 0 });
      this.io.observe(el);
    });
  }

  /** Percentages climb from 0 alongside the squares (about 3.4s, ease-out). */
  private countUp(): void {
    const delay = 500, dur = 3400;
    const t0 = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - t0 - delay) / dur));
      this.progress.set(1 - Math.pow(1 - t, 3));
      if (t < 1) this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  }

  protected shownPct(pct: number): number {
    return Math.round(pct * this.progress());
  }

  ngOnDestroy(): void {
    this.io?.disconnect();
    // The count-up animation only runs in the browser; the server has no animation frames.
    if (this.browser) cancelAnimationFrame(this.raf);
  }

  readonly hospitals = input.required<Hospital[]>();
  readonly title = input('Bed board');
  readonly subtitle = input('');
  readonly extraLabel = input('');
  readonly extraValue = input<string | number>('');
  readonly limit = input(6);

  protected readonly rows = computed<Row[]>(() =>
    this.hospitals()
      .slice(0, this.limit())
      .map((h) => {
        const total = Math.max(1, h.beds_total);
        const free = Math.min(h.beds_available, total);
        const occ = Math.round(((total - free) / total) * CELLS);
        const icu = Math.min(CELLS - occ, Math.max(0, Math.round((h.icu_available / total) * CELLS * 2)));
        const cells: Row['cells'] = [];
        for (let i = 0; i < CELLS; i++) {
          if (!h.is_intake_active) cells.push('paused');
          else cells.push(i < occ ? 'occ' : i < occ + icu ? 'icu' : 'free');
        }
        return { id: h.id, name: h.name, paused: !h.is_intake_active, pct: Math.round(((total - free) / total) * 100), cells };
      }),
  );

  protected readonly totals = computed(() => {
    const list = this.hospitals();
    const total = list.reduce((n, h) => n + h.beds_total, 0);
    const free = list.filter((h) => h.is_intake_active).reduce((n, h) => n + h.beds_available, 0);
    return { total, free, occupied: total - list.reduce((n, h) => n + h.beds_available, 0), icu: list.reduce((n, h) => n + h.icu_available, 0) };
  });
}
