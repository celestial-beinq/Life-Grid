import { Component, inject, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { LocationService } from '../../core/services/location.service';
import { LogoComponent } from '../../shared/logo';

/** Carely-styled public navigation header with Life-Grid city switcher and role actions. */
@Component({
  selector: 'app-header',
  imports: [RouterLink, RouterLinkActive, FormsModule, LogoComponent],
  templateUrl: './header.html',
  styleUrl: './header.css',
})
export class Header {
  protected readonly auth = inject(AuthService);
  protected readonly loc = inject(LocationService);
  protected readonly open = signal(false);
  protected readonly term = signal('');
  readonly search = output<string>();

  protected submit(): void {
    this.search.emit(this.term().trim());
    this.open.set(false);
  }
}
