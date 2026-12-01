import { Component, input } from '@angular/core';

/**
 * The queue token, drawn as a notched paper ticket.
 * Left side holds projected content; the stub carries the code.
 */
@Component({
  selector: 'app-ticket',
  template: `
    <div class="ticket" [class.ticket-emg]="emergency()" [class.ticket-called]="called()">
      <div class="ticket-main"><ng-content /></div>
      <div class="ticket-stub">
        <span class="text-meta">{{ stubLabel() }}</span>
        <span class="ticket-code" [class.ticket-code-sm]="small()" [attr.aria-label]="'Token ' + code()">{{ code() }}</span>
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
