import { Component, inject, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { LocationService } from '../../core/services/location.service';
import { LogoComponent } from '../../shared/logo';

/** Public site header: emergency banner, blue service bar with location & search, section links. */
@Component({
  selector: 'app-header',
  imports: [RouterLink, FormsModule, LogoComponent],
  templateUrl: './header.html',
  styleUrl: './header.css',
})
export class Header {
  protected readonly auth = inject(AuthService);
  protected readonly loc = inject(LocationService);
  protected readonly open = signal(false);
  protected readonly term = signal('');
  /** Emits the search term; the page filters its hospital directory with it. */
  readonly search = output<string>();

  protected submit(): void {
    this.search.emit(this.term().trim());
    this.open.set(false);
  }
}
