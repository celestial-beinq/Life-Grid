import { Component, DestroyRef, PLATFORM_ID, computed, effect, inject, output, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { filter } from 'rxjs';
import { AuthService } from '../../core/services/auth.service';
import { LocationService } from '../../core/services/location.service';
import { HospitalService } from '../../core/services/hospital.service';
import { LogoComponent } from '../../shared/logo';
import { CityPickerComponent } from '../../shared/city-picker';
import { SosService } from '../../shared/sos';

/**
 * Public navigation: a slim emergency line over a white bar. Underlined active
 * link, live hospital count for the chosen city, Emergency as a red outline
 * button, and a drop-down drawer on phones.
 */
@Component({
  selector: 'app-header',
  imports: [RouterLink, RouterLinkActive, LogoComponent, CityPickerComponent],
  templateUrl: './header.html',
  styleUrl: './header.css',
})
export class Header {
  protected readonly auth = inject(AuthService);
  protected readonly loc = inject(LocationService);
  protected readonly sos = inject(SosService);
  private readonly hs = inject(HospitalService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  protected readonly open = signal(false);
  protected readonly scrolled = signal(false);
  protected readonly term = signal('');
  readonly search = output<string>();

  /** Hospitals in the selected city, shown as a badge on the Hospitals link. */
  protected readonly cityCount = computed(() => this.hs.hospitals().filter((h) => h.city === this.loc.city()).length);

  constructor() {
    const destroyRef = inject(DestroyRef);
    inject(Router)
      .events.pipe(filter((e) => e instanceof NavigationEnd))
      .subscribe(() => this.open.set(false));

    if (this.browser) {
      const onScroll = () => this.scrolled.set(window.scrollY > 8);
      onScroll();
      window.addEventListener('scroll', onScroll, { passive: true });
      destroyRef.onDestroy(() => window.removeEventListener('scroll', onScroll));

      // Lock page scroll while the full-screen menu is open.
      effect(() => {
        document.body.style.overflow = this.open() ? 'hidden' : '';
      });
      destroyRef.onDestroy(() => (document.body.style.overflow = ''));
    }
  }

  protected submit(): void {
    this.search.emit(this.term().trim());
    this.open.set(false);
  }
}
