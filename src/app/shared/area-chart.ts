import { Component, computed, input, signal } from '@angular/core';
import { BarDatum, niceAxis } from './bar-chart';

/** SVG user-space width; the plot stretches to its box, strokes stay 2px. */
const W = 1000;

/**
 * Monotone cubic path (Fritsch–Carlson) through the points, so the curve is
 * smooth but never overshoots — a count can't dip below zero between hours.
 */
function monotoneSegments(pts: [number, number][]): string[] {
  const n = pts.length;
  if (n < 2) return [];
  const dx: number[] = [], m: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx.push(pts[i + 1][0] - pts[i][0]);
    m.push((pts[i + 1][1] - pts[i][1]) / dx[i]);
  }
  const t: number[] = [m[0]];
  for (let i = 1; i < n - 1; i++) t.push(m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2);
  t.push(m[n - 2]);
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) { t[i] = 0; t[i + 1] = 0; continue; }
    const a = t[i] / m[i], b = t[i + 1] / m[i], h = a * a + b * b;
    if (h > 9) { const s = 3 / Math.sqrt(h); t[i] = s * a * m[i]; t[i + 1] = s * b * m[i]; }
  }
  const segs: string[] = [];
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], h = dx[i] / 3;
    segs.push(`C${x0 + h},${y0 + t[i] * h} ${x1 - h},${y1 - t[i + 1] * h} ${x1},${y1}`);
  }
  return segs;
}

const move = (p: [number, number]) => `M${p[0]},${p[1]}`;

/**
 * Single-series area chart for counts over time (dataviz skill): one hue,
 * 2px monotone line over a soft fill, true-scale gridlines, the peak
 * labelled directly, a "Now" marker so hours still to come don't read as
 * zero, a crosshair + tooltip on hover/focus, and a table view.
 */
@Component({
  selector: 'app-area-chart',
  template: `
    <div class="chart-tools">
      <button type="button" class="btn btn-sm btn-ghost" (click)="asTable.set(!asTable())" [attr.aria-pressed]="asTable()">
        <i class="bi" [class.bi-table]="!asTable()" [class.bi-graph-up]="asTable()" aria-hidden="true"></i>
        {{ asTable() ? 'Show chart' : 'Show table' }}
      </button>
    </div>

    @if (asTable()) {
      <div class="table-frame tbl">
        <table class="table table-lg">
          <caption class="visually-hidden">{{ label() }}</caption>
          <thead><tr><th scope="col">Time</th><th scope="col" class="text-end">Value</th></tr></thead>
          <tbody>
            @for (d of data(); track d.label; let i = $index) {
              <tr><td>{{ d.detail ?? d.label }}</td><td class="text-end tabular">{{ i <= last() ? fmt(d.value) : 'Not yet' }}@if (i === last() && upTo() !== null) { <span class="text-meta"> so far</span> }</td></tr>
            }
          </tbody>
        </table>
      </div>
    } @else {
      <div class="ac" [style.height.px]="height()">
        <div class="axis" aria-hidden="true">
          @for (t of ticks(); track $index) { <span class="tabular" [style.bottom.%]="pct(t)">{{ t }}</span> }
        </div>
        <div class="plot" (mouseleave)="hover.set(null)">
          <div class="grid" aria-hidden="true">
            @for (t of ticks(); track $index) { <span [class.base]="t === 0" [style.bottom.%]="pct(t)"></span> }
          </div>

          @if (later()) {
            <div class="later" aria-hidden="true" [style.left.%]="xPct(last())"></div>
            <span class="now-tag" aria-hidden="true" [style.left.%]="xPct(last())">Now</span>
          }

          <svg class="svg" [attr.viewBox]="'0 0 ' + W + ' 100'" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <linearGradient [attr.id]="gid" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" class="g0" />
                <stop offset="1" class="g1" />
              </linearGradient>
            </defs>
            <path class="area" [attr.d]="areaPath()" [attr.fill]="'url(#' + gid + ')'" />
            <path class="line" [attr.d]="linePath()" />
            @if (partialPath()) { <path class="line partial" [attr.d]="partialPath()" /> }
          </svg>

          @if (hover() !== null) {
            @let h = hover()!;
            <div class="cross" aria-hidden="true" [style.left.%]="xPct(h)"></div>
          }

          @for (d of data(); track d.label; let i = $index) {
            @if (i <= last() && (i === peak() || hover() === i)) {
              <span class="dot" aria-hidden="true" [class.on]="hover() === i"
                    [style.left.%]="xPct(i)" [style.bottom.%]="pct(d.value)"></span>
            }
          }
          @if (peak() >= 0 && hover() === null) {
            @let p = data()[peak()];
            <span class="peak-tag tabular" aria-hidden="true" [style.left.%]="xPct(peak())" [style.bottom.%]="pct(p.value)">
              {{ fmt(p.value) }} <small>peak</small>
            </span>
          }

          <div class="hits" role="group" [attr.aria-label]="label()">
            @for (d of data(); track d.label; let i = $index) {
              <div class="hit" tabindex="0"
                   [attr.aria-label]="(d.detail ?? d.label) + ': ' + (i <= last() ? fmt(d.value) : 'not yet')"
                   (mouseenter)="hover.set(i)" (focus)="hover.set(i)" (blur)="hover.set(null)">
                @if (hover() === i) {
                  <div class="tip" role="tooltip" [class.start]="i < 2" [class.end]="i > data().length - 3"
                       [style.bottom.%]="i <= last() ? pct(d.value) : 0">
                    <strong class="tabular">{{ i <= last() ? fmt(d.value) : 'Not yet' }}@if (i === last() && upTo() !== null) { <small> so far</small> }</strong>
                    <span>{{ d.detail ?? d.label }}</span>
                  </div>
                }
              </div>
            }
          </div>
        </div>
      </div>
      <div class="xlabels" aria-hidden="true">
        @for (d of data(); track d.label; let i = $index) {
          <span [class.on]="hover() === i" [class.future]="i > last()">@if (i % showEvery() === 0) { {{ d.label }} }</span>
        }
      </div>
    }
  `,
  styles: `
    :host { display: block; }
    .chart-tools { display: flex; justify-content: flex-end; margin: -.5rem 0 1rem; }
    .tbl { max-height: 320px; overflow-y: auto; border: 1px solid var(--border); border-radius: var(--radius); }

    .ac { display: grid; grid-template-columns: 2.25rem 1fr; gap: .5rem; margin-top: 2rem; }
    .axis { position: relative; height: 100%; font-size: var(--text-meta); color: var(--ink-3); }
    .axis span { position: absolute; right: 0; transform: translateY(50%); line-height: 1; }
    .plot { position: relative; height: 100%; }
    .grid { position: absolute; inset: 0; pointer-events: none; }
    .grid span { position: absolute; left: 0; right: 0; border-top: 1px dashed var(--border); }
    .grid span.base { border-top: 1px solid var(--border-strong); }

    .svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; pointer-events: none; }
    .g0 { stop-color: var(--blue); stop-opacity: .22; }
    .g1 { stop-color: var(--blue); stop-opacity: 0; }
    .line.partial { stroke-dasharray: 5 5; }
    .line { fill: none; stroke: var(--blue); stroke-width: 2; vector-effect: non-scaling-stroke; stroke-linejoin: round; stroke-linecap: round; }

    /* Hours still to come: hatched, with a "Now" rule. */
    .later {
      position: absolute; top: 0; bottom: 0; right: 0; pointer-events: none;
      border-left: 1px dashed var(--ink-3);
      background: repeating-linear-gradient(135deg, transparent 0 6px, rgba(14, 26, 58, .035) 6px 7px);
    }
    .now-tag {
      position: absolute; top: -1.15rem; transform: translateX(-50%); font-size: var(--text-meta); line-height: 1;
      color: var(--ink-2); font-weight: 500; pointer-events: none;
    }

    .cross { position: absolute; top: 0; bottom: 0; border-left: 1px solid var(--border-strong); pointer-events: none; }
    .dot {
      position: absolute; width: 10px; height: 10px; margin: 0 0 -5px -5px; border-radius: 50%;
      background: var(--blue); box-shadow: 0 0 0 2px var(--paper); pointer-events: none; z-index: 2;
    }
    .dot.on { width: 12px; height: 12px; margin: 0 0 -6px -6px; }
    .peak-tag {
      position: absolute; transform: translate(-50%, -12px); font-size: var(--text-secondary); font-weight: 600; color: var(--ink);
      white-space: nowrap; line-height: 1; pointer-events: none;
    }
    .peak-tag small { font-weight: 400; color: var(--ink-3); font-size: var(--text-meta); }

    .hits { position: absolute; inset: 0; display: flex; z-index: 3; }
    .hit { flex: 1; position: relative; outline: none; }
    .hit:focus-visible { box-shadow: inset 0 0 0 2px var(--focus); border-radius: 6px; }
    .tip {
      position: absolute; left: 50%; transform: translate(-50%, -14px); margin-bottom: 0; z-index: 5; pointer-events: none;
      background: var(--surface-ink); color: var(--ink-on-dark); padding: .375rem .625rem; border-radius: var(--radius-sm);
      font-size: var(--text-meta); white-space: nowrap; display: flex; flex-direction: column; box-shadow: 0 6px 16px rgba(14, 26, 58, .18);
    }
    .tip.start { left: 0; transform: translate(0, -14px); }
    .tip.end { left: auto; right: 0; transform: translate(0, -14px); }
    .tip strong { font-size: var(--text-secondary); color: #fff; }
    .tip strong small { font-weight: 400; color: var(--ink-on-dark); font-size: var(--text-meta); }

    .xlabels { display: flex; margin-left: 2.75rem; margin-top: .5rem; }
    .xlabels span { flex: 1; min-width: 0; text-align: center; font-size: var(--text-meta); color: var(--ink-3); white-space: nowrap; line-height: 1.25; }
    .xlabels span.on { color: var(--ink); font-weight: 500; }
    .xlabels span.future { opacity: .6; }
    @media (max-width: 575.98px) {
      .xlabels span:nth-child(even) { visibility: hidden; }
    }
  `,
})
export class AreaChartComponent {
  readonly data = input.required<BarDatum[]>();
  readonly label = input.required<string>();
  readonly unit = input('');
  readonly height = input(240);
  /** Index of the last point that has happened; later points are drawn as "not yet". Null = all. */
  readonly upTo = input<number | null>(null);

  protected readonly W = W;
  protected readonly gid = `ac-grad-${Math.random().toString(36).slice(2, 8)}`;
  protected readonly asTable = signal(false);
  protected readonly hover = signal<number | null>(null);

  protected readonly last = computed(() => {
    const n = this.data().length - 1;
    const u = this.upTo();
    return u === null ? n : Math.max(0, Math.min(n, u));
  });
  protected readonly later = computed(() => this.last() < this.data().length - 1);

  private readonly axis = computed(() => {
    const vals = this.data().slice(0, this.last() + 1).map((d) => d.value);
    return niceAxis(Math.max(0, ...vals), vals.every((v) => Number.isInteger(v)));
  });
  protected readonly ticks = computed(() => this.axis().ticks);

  /** Highest observed point, or -1 when everything so far is zero. */
  protected readonly peak = computed(() => {
    const d = this.data();
    let best = -1;
    for (let i = 0; i <= this.last(); i++) if (d[i].value > 0 && (best < 0 || d[i].value > d[best].value)) best = i;
    return best;
  });

  protected readonly showEvery = computed(() => Math.max(1, Math.ceil(this.data().length / 12)));

  /** Points sit at the centre of each column, matching the x labels. */
  protected xPct(i: number): number {
    return ((i + 0.5) / this.data().length) * 100;
  }

  protected pct(v: number): number {
    return (v / this.axis().top) * 100;
  }

  private readonly points = computed<[number, number][]>(() =>
    this.data().slice(0, this.last() + 1).map((d, i) => [(this.xPct(i) / 100) * W, 100 - this.pct(d.value)]),
  );

  private readonly segs = computed(() => monotoneSegments(this.points()));
  /** The hour in progress is only partly counted, so its stretch of line is dashed. */
  private readonly hasPartial = computed(() => this.upTo() !== null && this.segs().length > 0);

  protected readonly linePath = computed(() => {
    const p = this.points(), s = this.segs();
    if (!p.length) return '';
    return [move(p[0]), ...(this.hasPartial() ? s.slice(0, -1) : s)].join(' ');
  });
  protected readonly partialPath = computed(() => {
    const p = this.points(), s = this.segs();
    return this.hasPartial() ? `${move(p[p.length - 2])} ${s[s.length - 1]}` : '';
  });
  protected readonly areaPath = computed(() => {
    const p = this.points();
    if (!p.length) return '';
    return `${[move(p[0]), ...this.segs()].join(' ')} L${p[p.length - 1][0]},100 L${p[0][0]},100 Z`;
  });

  protected fmt(v: number): string {
    return `${Math.round(v * 10) / 10}${this.unit() ? ' ' + this.unit() : ''}`;
  }
}
