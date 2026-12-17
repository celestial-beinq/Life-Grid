import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/**
 * Split-flap token, like the "Now serving" board in a hospital waiting room.
 * Each character sits on its own tile. Tiles are tracked by character and
 * position, so when the code changes only the tiles that changed flip over.
 */
@Component({
  selector: 'app-flap',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span
    class="flaps"
    [class.flaps-emg]="tone() === 'emg'"
    [class.flaps-done]="tone() === 'done'"
    [class.flaps-flip]="flip()"
    [style.font-size]="size()"
    role="img"
    [attr.aria-label]="label() || code()"
    >@for (c of chars(); track c + ':' + $index) {<span aria-hidden="true" [class.sep]="c === '-'">{{ c }}</span>}</span
  >`,
  styles: `:host { display: inline-flex; }`,
})
export class Flap {
  readonly code = input.required<string>();
  readonly tone = input<'reg' | 'emg' | 'done'>('reg');
  readonly size = input<string>('1.5rem');
  readonly flip = input(true);
  readonly label = input<string>('');
  protected readonly chars = computed(() => [...(this.code() ?? '').toUpperCase()]);
}
