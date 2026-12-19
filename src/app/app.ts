import { Component, inject } from '@angular/core';
import { SosService } from './shared/sos';
import { RouterOutlet } from '@angular/router';
import { ToastStackComponent } from './shared/toast-stack';
import { RevealService } from './shared/reveal';
import { SosDialogComponent } from './shared/sos-dialog';
import { DataStatusComponent } from './shared/data-status';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, ToastStackComponent, SosDialogComponent, DataStatusComponent],
  // The SOS form is only downloaded the first time someone opens it.
  template: `<app-data-status /><router-outlet />@defer (when sos.isOpen()) { <app-sos-dialog /> }<app-toast-stack />`,
})
export class App {
  protected readonly sos = inject(SosService);

  constructor() {
    inject(RevealService).start();
  }
}
