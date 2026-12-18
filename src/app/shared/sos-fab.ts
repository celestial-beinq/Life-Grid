import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SosService } from './sos';

/**
 * Floating Emergency SOS button for the public home page and the sign-in
 * page. When this browser has an alert in progress, a link to track it sits
 * above the button.
 */
@Component({
  selector: 'app-sos-fab',
  imports: [RouterLink],
  template: `
    <div class="fab-wrap" data-no-reveal>
      @if (sos.active(); as a) {
        <a class="track" [routerLink]="['/sos', a.id]">
          <span class="track-dot" [class.ok]="a.status === 'accepted'" aria-hidden="true"></span>
          <span><b class="mono">{{ a.reference }}</b> {{ a.status === 'accepted' ? 'Accepted' : 'Waiting for reply' }}</span>
          <i class="bi bi-chevron-right" aria-hidden="true"></i>
        </a>
      }
      <button type="button" class="fab" (click)="sos.open()" aria-haspopup="dialog">
        <span class="fab-ico" aria-hidden="true"><i class="bi bi-broadcast"></i></span>
        <span class="fab-txt"><b>SOS</b><small>Emergency</small></span>
      </button>
    </div>
  `,
  styles: `
    .fab-wrap {
      position: fixed; right: max(1rem, env(safe-area-inset-right)); bottom: max(1rem, env(safe-area-inset-bottom));
      z-index: 1040; display: flex; flex-direction: column; align-items: flex-end; gap: .5rem;
    }
    .fab {
      display: inline-flex; align-items: center; gap: .6rem; border: 0; cursor: pointer;
      padding: .45rem 1.1rem .45rem .45rem; border-radius: 999px; background: var(--alert); color: #fff;
      box-shadow: 0 14px 30px -10px rgba(214, 48, 39, .7), 0 2px 6px rgba(14, 26, 58, .2);
      transition: transform 150ms ease-out, box-shadow 150ms ease-out, background-color 150ms ease-out;
    }
    .fab:hover { background: var(--alert-hover); transform: translateY(-2px); }
    .fab:active { transform: translateY(0); }
    .fab:focus-visible { outline: 3px solid var(--navy); outline-offset: 3px; }
    .fab-ico {
      position: relative; width: 40px; height: 40px; border-radius: 50%; display: grid; place-items: center;
      background: rgba(255, 255, 255, .18); font-size: 1.1rem;
    }
    /* A calm pulse so the button is findable in a hurry. */
    .fab-ico::after {
      content: ''; position: absolute; inset: 0; border-radius: 50%; border: 2px solid rgba(255, 255, 255, .8);
      animation: fab-ring 2s ease-out infinite;
    }
    @keyframes fab-ring { from { opacity: .8; transform: scale(1); } to { opacity: 0; transform: scale(1.6); } }
    .fab-txt { display: flex; flex-direction: column; line-height: 1.05; text-align: left; }
    .fab-txt b { font-size: 1.05rem; font-weight: 600; letter-spacing: .06em; }
    .fab-txt small { font-size: .7rem; opacity: .85; }

    .track {
      display: inline-flex; align-items: center; gap: .5rem; padding: .45rem .7rem; border-radius: 10px;
      background: var(--paper); color: var(--ink); text-decoration: none; font-size: var(--text-meta);
      box-shadow: var(--shadow-card); border: 1px solid var(--line);
    }
    .track:hover { border-color: var(--line-strong); }
    .track-dot { width: 8px; height: 8px; border-radius: 50%; background: #d08a12; }
    .track-dot.ok { background: #1f9d55; }

    @media (max-width: 575.98px) {
      .fab { padding-right: .9rem; }
      .fab-txt small { display: none; }
    }
    @media print { .fab-wrap { display: none; } }
  `,
})
export class SosFabComponent {
  protected readonly sos = inject(SosService);
}
