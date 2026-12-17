import { Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ToastStackComponent } from './shared/toast-stack';
import { RevealService } from './shared/reveal';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, ToastStackComponent],
  template: `<router-outlet /><app-toast-stack />`,
})
export class App {
  constructor() {
    inject(RevealService).start();
  }
}
