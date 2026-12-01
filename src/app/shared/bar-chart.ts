import { Component, computed, input, signal } from '@angular/core';

export interface BarDatum {
  label: string;
  value: number;
  /** Longer label for tooltip / table (e.g. full date). */
  detail?: string;
}

/**
 * Single-series bar chart (dataviz skill): one hue, recessive grid,
 * 4px rounded data-ends, 2px gaps, per-bar hover/focus tooltip, table view.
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
  /** Highlight the max bar with a direct label (selective labelling). */
  readonly labelMax = input(true);

  protected readonly asTable = signal(false);
  protected readonly hover = signal<number | null>(null);

  protected readonly max = computed(() => {
    const m = Math.max(0, ...this.data().map((d) => d.value));
    if (m === 0) return 1;
    const mag = 10 ** Math.floor(Math.log10(m));
    return Math.ceil(m / mag) * mag;
  });
  protected readonly ticks = computed(() => [1, 0.5, 0].map((f) => Math.round(this.max() * f)));
  protected readonly maxIndex = computed(() => {
    const d = this.data();
    return d.reduce((best, x, i) => (x.value > d[best].value ? i : best), 0);
  });
  protected readonly showEvery = computed(() => Math.max(1, Math.ceil(this.data().length / 10)));

  protected pct(v: number): number {
    return (v / this.max()) * 100;
  }

  protected fmt(v: number): string {
    return `${Math.round(v * 10) / 10}${this.unit() ? ' ' + this.unit() : ''}`;
  }
}
