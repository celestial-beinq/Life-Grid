import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LogoComponent } from '../shared/logo';
import { PHOTO_CREDITS } from './home/photo-credits';

/** Attribution for the Creative Commons photos on the home page. */
@Component({
  selector: 'app-credits',
  imports: [RouterLink, LogoComponent],
  template: `
    <div class="page page-narrow">
      <a routerLink="/" class="back-link"><i class="bi bi-arrow-left" aria-hidden="true"></i> Home</a>
      <div class="page-head">
        <div>
          <h1>Photo credits</h1>
          <p>Photos on the home page come from Wikimedia Commons and are used under the licences below. They have been resized and cropped.</p>
        </div>
      </div>
      <div class="panel">
        <ul class="credits">
          @for (c of credits; track c.slot) {
            <li>
              <img [src]="'images/landing/' + c.slot + '.jpg'" alt="" loading="lazy" />
              <span>
                <a [href]="c.source" target="_blank" rel="noopener">{{ c.title.replace('.jpg', '') }}</a>
                <span class="text-meta d-block">
                  by {{ c.author }},
                  @if (c.licenseUrl) { <a [href]="c.licenseUrl" target="_blank" rel="noopener">{{ c.license }}</a> } @else { {{ c.license }} }
                </span>
              </span>
            </li>
          }
        </ul>
      </div>
    </div>
  `,
  styles: `
    .credits { list-style: none; margin: 0; padding: 0; }
    .credits li { display: flex; gap: 1rem; align-items: center; padding: .75rem 1.25rem; border-bottom: 1px solid var(--border); font-size: var(--text-secondary); }
    .credits li:last-child { border-bottom: 0; }
    .credits img { width: 64px; height: 48px; object-fit: cover; border-radius: 6px; flex: none; }
  `,
})
export class CreditsPage {
  protected readonly credits = PHOTO_CREDITS;
}
