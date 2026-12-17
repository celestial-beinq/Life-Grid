import { Component, computed, input } from '@angular/core';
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
        @for (r of rows(); track r.id) {
          <div class="bb-row" role="row">
            <span class="bb-name" role="rowheader">{{ r.name }}</span>
            <span class="bb-cells" role="cell" [attr.aria-label]="r.paused ? 'Emergency intake paused' : r.pct + '% occupied'">
              @for (c of r.cells; track $index) { <i [class]="'c c-' + c"></i> }
            </span>
            <span class="bb-pct mono" role="cell">{{ r.paused ? 'Paused' : r.pct + '%' }}</span>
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
    .c { display: block; aspect-ratio: 1; border-radius: 4px; }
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
export class BedBoardComponent {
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
