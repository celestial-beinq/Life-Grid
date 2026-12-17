import { Component, computed, input, signal } from '@angular/core';

export interface BarDatum {
  label: string;
  value: number;
  /** Longer label for tooltip / table (e.g. full date). */
  detail?: string;
  /** Second line under the x label (e.g. weekday). */
  sub?: string;
}

/** Bars up to this count get a value printed on top; denser charts label only the peak. */
const LABEL_ALL_MAX = 16;

/**
 * "Nice" axis step for ~4 gridlines: 1, 2, 5 × 10^n, never a fraction when
 * every value is a whole number (so a 0–5 axis reads 0, 1, 2, 3, 4, 5 —
 * not 0, 3, 5 with the 3 drawn at 2.5).
 */
export function niceAxis(max: number, wholeNumbers: boolean): { top: number; ticks: number[] } {
  if (max <= 0) return { top: 4, ticks: [4, 3, 2, 1, 0] };
  const raw = max / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  let step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10) * mag;
  if (wholeNumbers) step = Math.max(1, Math.round(step));
  const top = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let t = top; t >= 0; t -= step) ticks.push(Math.round(t * 100) / 100);
  return { top, ticks };
}

/**
 * Single-series bar chart (dataviz skill): one hue with the peak emphasised,
 * true-to-scale gridlines, direct value labels, hover/focus tooltip,
 * optional average line, and a table view.
 */
@Component({
  selector: 'app-bar-chart',
  templateUrl: './bar-chart.html',
  styleUrl: './bar-chart.css',
})
export class BarChartComponent {
  readonly data = input.required<BarDatum[]>();
  readonly unit = input('');
  readonly label = input.required<string>();
  readonly horizontal = input(false);
  readonly height = input(200);
  /** Emphasise the highest bar (solid colour + label). */
  readonly labelMax = input(true);
  /** Draw a dashed line at the mean of all bars. */
  readonly showAverage = input(false);

  protected readonly asTable = signal(false);
  protected readonly hover = signal<number | null>(null);

  private readonly axis = computed(() => {
    const vals = this.data().map((d) => d.value);
    return niceAxis(Math.max(0, ...vals), vals.every((v) => Number.isInteger(v)));
  });
  protected readonly ticks = computed(() => this.axis().ticks);
  protected readonly maxIndex = computed(() => {
    const d = this.data();
    return d.reduce((best, x, i) => (x.value > d[best].value ? i : best), 0);
  });
  protected readonly labelAll = computed(() => this.data().length <= LABEL_ALL_MAX);
  protected readonly showEvery = computed(() => (this.labelAll() ? 1 : Math.ceil(this.data().length / 10)));
  protected readonly average = computed(() => {
    const d = this.data();
    return d.length ? d.reduce((s, x) => s + x.value, 0) / d.length : 0;
  });

  protected pct(v: number): number {
    return (v / this.axis().top) * 100;
  }

  protected fmt(v: number): string {
    return `${Math.round(v * 10) / 10}${this.unit() ? ' ' + this.unit() : ''}`;
  }

  /** Value printed above a bar: every bar on sparse charts, else just the peak. */
  protected showValue(i: number): boolean {
    return this.labelAll() || (this.labelMax() && i === this.maxIndex());
  }
}
