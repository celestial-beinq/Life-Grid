import { Component, computed, input } from '@angular/core';
import { STATUS_LABEL } from './labels';

@Component({
  selector: 'app-status',
  template: `<span class="status" [class]="'status status-' + value()">{{ label() }}</span>`,
})
export class StatusComponent {
  readonly value = input.required<keyof typeof STATUS_LABEL>();
  readonly label = computed(() => STATUS_LABEL[this.value()] ?? this.value());
}
