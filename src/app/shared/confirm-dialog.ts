import { Component, ElementRef, afterNextRender, input, output, viewChild } from '@angular/core';

/** Opaque modal with focus trap-lite: focuses the primary action, Esc cancels. */
@Component({
  selector: 'app-confirm-dialog',
  template: `
    <div class="lg-scrim" (click)="cancel.emit()" (keydown.escape)="cancel.emit()">
      <div class="lg-dialog" role="dialog" aria-modal="true" [attr.aria-labelledby]="'dlg-title'" (click)="$event.stopPropagation()">
        <div class="lg-dialog-head"><h2 id="dlg-title">{{ title() }}</h2></div>
        <div class="lg-dialog-body">
          <p class="text-secondary-ink mb-0">{{ body() }}</p>
          <ng-content />
        </div>
        <div class="lg-dialog-foot">
          <button type="button" class="btn btn-quiet" (click)="cancel.emit()">{{ cancelLabel() }}</button>
          <button #primary type="button" class="btn" [class.btn-emergency]="danger()" [class.btn-primary]="!danger()"
                  [disabled]="disabled()" (click)="confirm.emit()">{{ confirmLabel() }}</button>
        </div>
      </div>
    </div>
  `,
})
export class ConfirmDialogComponent {
  readonly title = input.required<string>();
  readonly body = input('');
  readonly confirmLabel = input.required<string>();
  readonly cancelLabel = input('Keep it');
  readonly danger = input(false);
  readonly disabled = input(false);
  readonly confirm = output<void>();
  readonly cancel = output<void>();
  private readonly primary = viewChild<ElementRef<HTMLButtonElement>>('primary');

  constructor() {
    afterNextRender(() => this.primary()?.nativeElement.focus());
  }
}
