import { Component, computed, input } from '@angular/core';
import { Severity } from '../core/models';
import { SEVERITY_LABEL } from './labels';

@Component({
  selector: 'app-severity',
  template: `<span class="sev" [class]="'sev sev-' + value()"><i class="bi" [class]="icon()" aria-hidden="true"></i>{{ label() }}</span>`,
})
export class SeverityComponent {
  readonly value = input.required<Severity>();
  readonly label = computed(() => SEVERITY_LABEL[this.value()]);
  readonly icon = computed(() =>
    this.value() === 'critical' ? 'bi bi-exclamation-octagon-fill' : this.value() === 'urgent' ? 'bi bi-exclamation-triangle-fill' : 'bi bi-dash-circle',
  );
}
