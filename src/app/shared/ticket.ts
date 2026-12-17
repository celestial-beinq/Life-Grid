import { Component, input } from '@angular/core';
import { Flap } from './flap';

/**
 * The queue token as a ticket: details on the left, the split-flap code
 * on a dark stub on the right, like the board in the waiting room.
 */
@Component({
  selector: 'app-ticket',
  imports: [Flap],
  template: `
    <div class="ticket" [class.ticket-emg]="emergency()" [class.ticket-called]="called()">
      <div class="ticket-main"><ng-content /></div>
      <div class="ticket-stub">
        <span class="text-meta">{{ stubLabel() }}</span>
        <span class="ticket-code" [class.ticket-code-sm]="small()"><app-flap [code]="code()" [tone]="emergency() ? 'emg' : 'reg'" [size]="small() ? '1.05rem' : '1.45rem'" [label]="'Token ' + code()" /></span>
      </div>
    </div>
  `,
})
export class TicketComponent {
  readonly code = input.required<string>();
  readonly stubLabel = input('Your token');
  readonly emergency = input(false);
  readonly called = input(false);
  readonly small = input(false);
}
