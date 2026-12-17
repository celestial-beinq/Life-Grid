import { Component, ElementRef, computed, inject, signal, viewChild, viewChildren } from '@angular/core';
import { LocationService } from '../core/services/location.service';
import { HospitalService } from '../core/services/hospital.service';

/**
 * City switcher for the public header: a pill button that opens a small card
 * listing each supported city with its live hospital and bed counts.
 * Keyboard: arrows/Home/End move, Enter/Space picks, Escape or Tab closes.
 */
@Component({
  selector: 'app-city-picker',
  host: { '(document:pointerdown)': 'outside($event)' },
  template: `
    <button #trigger type="button" id="site-loc" class="trigger" [class.open]="open()"
            aria-haspopup="listbox" [attr.aria-expanded]="open()" aria-controls="city-list"
            [attr.aria-label]="'City: ' + loc.city() + '. Change city'"
            (click)="toggle()" (keydown)="triggerKey($event)">
      <i class="bi bi-geo-alt-fill" aria-hidden="true"></i>
      <span>{{ loc.city() }}</span>
      <i class="bi bi-chevron-down caret" aria-hidden="true"></i>
    </button>

    @if (open()) {
      <div class="pop" role="presentation">
        <p class="pop-head" id="city-list-label">Show hospitals in</p>
        <ul id="city-list" role="listbox" aria-labelledby="city-list-label"
            [attr.aria-activedescendant]="'city-opt-' + active()" (keydown)="listKey($event)" tabindex="-1" #list>
          @for (c of cities(); track c.city; let i = $index) {
            <li #opt [id]="'city-opt-' + i" role="option" class="opt"
                [class.active]="active() === i" [class.selected]="c.city === loc.city()"
                [attr.aria-selected]="c.city === loc.city()"
                (click)="pick(c.city)" (pointermove)="active.set(i)">
              <span class="pin" aria-hidden="true">{{ c.city.charAt(0) }}</span>
              <span class="txt">
                <span class="name">{{ c.city }}</span>
                <span class="meta">{{ c.state }}</span>
              </span>
              <span class="nums">
                <span class="n">{{ c.hospitals }} {{ c.hospitals === 1 ? 'hospital' : 'hospitals' }}</span>
                <span class="beds">{{ c.beds }} beds free</span>
              </span>
              <i class="bi bi-check-lg tick" aria-hidden="true"></i>
            </li>
          }
        </ul>
        <p class="pop-foot">More cities join as hospitals register.</p>
      </div>
    }
  `,
  styles: `
    :host { position: relative; display: inline-block; }

    .trigger {
      display: inline-flex; align-items: center; gap: 0.5rem;
      min-height: 40px; padding: 0 0.85rem 0 0.8rem;
      border: 1px solid transparent; border-radius: 999px;
      background: var(--wash); color: var(--ink);
      font: inherit; font-size: 0.9rem; cursor: pointer;
      transition: background-color var(--dur) var(--ease), border-color var(--dur) var(--ease);
    }
    .trigger:hover { background: var(--wash-2); }
    .trigger.open { background: var(--paper); border-color: var(--line); }
    .trigger > .bi-geo-alt-fill { color: var(--blue); font-size: 0.85rem; }
    .caret { font-size: 0.7rem; color: var(--ink-3); transition: transform var(--dur) var(--ease); }
    .trigger.open .caret { transform: rotate(180deg); color: var(--blue); }

    .pop {
      position: absolute; top: calc(100% + 10px); right: 0; z-index: 20;
      width: 290px; padding: 0.3rem;
      background: var(--paper); border: 1px solid var(--line); border-radius: 14px;
      box-shadow: var(--shadow-pop);
      animation: pop-in 140ms var(--ease);
      transform-origin: top right;
    }
    @keyframes pop-in { from { opacity: 0; transform: translateY(-4px) scale(0.98); } }
    @media (prefers-reduced-motion: reduce) { .pop { animation: none; } .caret { transition: none; } }

    .pop-head { margin: 0.3rem 0.5rem 0.2rem; font-size: 0.74rem; color: var(--ink-3); }
    .pop-foot {
      margin: 0.25rem 0 0; padding: 0.45rem 0.5rem 0.25rem;
      border-top: 1px solid var(--line); font-size: 0.72rem; color: var(--ink-3);
    }

    ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; outline: none; }

    .opt {
      display: grid; grid-template-columns: 26px minmax(0, 1fr) auto 14px; align-items: center; gap: 0.55rem;
      padding: 0.4rem 0.5rem; border-radius: 9px; cursor: pointer;
    }
    .opt.active { background: var(--wash); }
    .opt.selected { background: var(--blue-tint); }

    .pin {
      width: 26px; height: 26px; border-radius: 7px; display: grid; place-items: center;
      background: var(--wash); color: var(--ink-2); border: 1px solid var(--line);
      font-family: var(--font-mono); font-size: 0.75rem;
    }
    .selected .pin { background: var(--blue); border-color: var(--blue); color: #fff; }

    .txt { display: grid; min-width: 0; }
    .name { font-size: 0.88rem; color: var(--ink); font-weight: 500; line-height: 1.25; }
    .meta { font-size: 0.72rem; color: var(--ink-3); line-height: 1.3; }

    .nums { display: grid; justify-items: end; font-family: var(--font-mono); font-size: 0.68rem; line-height: 1.35; }
    .n { color: var(--ink-2); }
    .beds { color: var(--ok); }

    .tick { color: var(--blue); font-size: 0.9rem; visibility: hidden; }
    .selected .tick { visibility: visible; }

    @media (max-width: 575.98px) { .pop { width: min(290px, calc(100vw - 2rem)); } }
  `,
})
export class CityPickerComponent {
  protected readonly loc = inject(LocationService);
  private readonly hs = inject(HospitalService);
  private readonly host = inject(ElementRef<HTMLElement>);

  private readonly trigger = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');
  private readonly list = viewChild<ElementRef<HTMLUListElement>>('list');
  private readonly opts = viewChildren<ElementRef<HTMLLIElement>>('opt');

  protected readonly open = signal(false);
  protected readonly active = signal(0);

  protected readonly cities = computed(() => {
    const all = this.hs.hospitals();
    return this.loc.options.map((o) => {
      const here = all.filter((h) => h.city === o.city);
      return {
        city: o.city,
        state: o.state,
        hospitals: here.length,
        beds: here.reduce((n, h) => n + (h.beds_available ?? 0), 0),
      };
    });
  });

  protected toggle(): void {
    this.open() ? this.close() : this.show();
  }

  private show(): void {
    const i = this.loc.options.findIndex((o) => o.city === this.loc.city());
    this.active.set(Math.max(0, i));
    this.open.set(true);
    queueMicrotask(() => this.list()?.nativeElement.focus());
  }

  private close(refocus = true): void {
    this.open.set(false);
    if (refocus) this.trigger().nativeElement.focus();
  }

  protected pick(city: string): void {
    this.loc.setCity(city);
    this.close();
  }

  protected triggerKey(e: KeyboardEvent): void {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      this.show();
    }
  }

  protected listKey(e: KeyboardEvent): void {
    const last = this.loc.options.length - 1;
    const move = (i: number) => {
      e.preventDefault();
      this.active.set(i);
      this.opts()[i]?.nativeElement.scrollIntoView({ block: 'nearest' });
    };
    switch (e.key) {
      case 'ArrowDown': return move(Math.min(last, this.active() + 1));
      case 'ArrowUp': return move(Math.max(0, this.active() - 1));
      case 'Home': return move(0);
      case 'End': return move(last);
      case 'Enter':
      case ' ':
        e.preventDefault();
        return this.pick(this.loc.options[this.active()].city);
      case 'Escape':
        e.preventDefault();
        return this.close();
      case 'Tab':
        return this.close(false);
    }
  }

  protected outside(e: Event): void {
    if (this.open() && !this.host.nativeElement.contains(e.target as Node)) this.close(false);
  }
}
