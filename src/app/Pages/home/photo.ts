import { Component, input, signal } from '@angular/core';

/**
 * Image slot for the landing page. Loads /images/landing/<name>.jpg; until a
 * photo is dropped into public/images/landing it shows a quiet navy fill so
 * the layout still reads correctly.
 */
@Component({
  selector: 'app-photo',
  template: `
    <span class="ph" [class.ph-empty]="failed()">
      @if (!failed()) {
        <img [src]="'images/landing/' + name() + '.jpg'" [alt]="alt()" [attr.loading]="eager() ? 'eager' : 'lazy'"
             (error)="failed.set(true)" />
      } @else {
        <span class="ph-fallback" [attr.role]="alt() ? 'img' : null" [attr.aria-label]="alt() || null">
          @if (icon()) { <i [class]="'bi ' + icon()" aria-hidden="true"></i> }
        </span>
      }
    </span>
  `,
  styles: `
    :host { display: block; }
    .ph { display: block; width: 100%; height: 100%; overflow: hidden; border-radius: inherit; background: #dfe5ee; }
    .ph img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .ph-empty { background: linear-gradient(160deg, #2a3a55 0%, #1b2a41 100%); }
    .ph-fallback { width: 100%; height: 100%; display: grid; place-items: center; color: rgba(255,255,255,.28); font-size: 2rem; }
  `,
})
export class PhotoComponent {
  readonly name = input.required<string>();
  readonly alt = input('');
  readonly icon = input('bi-image');
  readonly eager = input(false);
  protected readonly failed = signal(false);
}
