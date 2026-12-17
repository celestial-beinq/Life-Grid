import { Injectable, NgZone, PLATFORM_ID, inject } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';

/**
 * What animates in, scanned inside each page's <main> (or the routed page on
 * screens without one). The first match wins: once a card is chosen, its own
 * headings, text and buttons ride along with it instead of animating again.
 */
const SELECTOR = [
  'h1', 'h2', 'h3', 'h4', 'p', 'ul', 'ol', 'dl', 'blockquote', 'figure', 'img', 'table',
  '.table-frame', '.panel', '.card', '.card-lg', '[class*="card"]', '.metric', '.widget', '.stage', '.rail',
  '.btn', '.seg', '.chip', '.tag', 'form', '.form-control', '.form-select', '.alert',
  'app-bar-chart', 'app-area-chart', 'app-hospital-map', 'app-bed-board', 'app-live-token', 'app-ticket',
].join(',');

/** Never animated: chrome, overlays and anything that opts out. */
const EXCLUDE = 'nav, header, footer, aside, [role="dialog"], [role="tooltip"], .modal, .dropdown-menu, app-date-range, app-toast-stack, .visually-hidden, .marquee, [data-no-reveal]';

/** Delay between items that enter together; capped so the last waits at most 800ms. */
const STAGGER_MS = 100;
const STAGGER_MAX = 8;

/**
 * Scroll-in reveal for every page: a 28px rise and fade (700ms, ease-out),
 * staggered when several items enter at once. Runs once per navigation, so
 * live updates (queues, triage) never re-animate. Skipped entirely under
 * prefers-reduced-motion. The inline boot script in index.html hides page
 * content until the first scan, so server-rendered text doesn't flash.
 */
@Injectable({ providedIn: 'root' })
export class RevealService {
  private readonly router = inject(Router);
  private readonly zone = inject(NgZone);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private io?: IntersectionObserver;
  private started = false;

  start(): void {
    if (!this.browser || this.started) return;
    this.started = true;
    const html = document.documentElement;
    const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce || typeof IntersectionObserver === 'undefined') {
      html.classList.remove('rv-boot');
      return;
    }
    this.zone.runOutsideAngular(() => {
      this.io = new IntersectionObserver((entries) => this.enter(entries), { rootMargin: '0px 0px -6% 0px', threshold: 0.01 });
    });
    this.router.events.pipe(filter((e) => e instanceof NavigationEnd)).subscribe(() => this.schedule());
  }

  private schedule(): void {
    this.zone.runOutsideAngular(() => {
      // First pass runs before the next paint; the later passes pick up content
      // that renders a moment after (lazy data, @defer), but only off-screen,
      // so nothing already visible blinks out.
      requestAnimationFrame(() => {
        this.scan(false);
        document.documentElement.classList.remove('rv-boot');
      });
      setTimeout(() => this.scan(true), 150);
      setTimeout(() => this.scan(true), 600);
    });
  }

  private roots(): Element[] {
    const mains = Array.from(document.querySelectorAll('main'));
    if (mains.length) return mains;
    return Array.from(document.querySelectorAll('app-root > :not(router-outlet):not(app-toast-stack)'));
  }

  private scan(offscreenOnly: boolean): void {
    const vh = window.innerHeight;
    for (const root of this.roots()) {
      for (const el of Array.from(root.querySelectorAll<HTMLElement>(SELECTOR))) {
        if (el.hasAttribute('data-rv')) continue;
        el.setAttribute('data-rv', '');
        if (el.parentElement?.closest('[data-rv-unit]') || el.closest(EXCLUDE)) continue;
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.display === 'contents' || cs.position === 'fixed' || cs.position === 'sticky') continue;
        // Already has its own entrance or live animation (or sits in one, like the ticker).
        if (cs.animationName !== 'none' || (el.parentElement && getComputedStyle(el.parentElement).animationName !== 'none')) continue;
        if (offscreenOnly) {
          const r = el.getBoundingClientRect();
          if (r.top < vh && r.bottom > 0) continue;
        }
        el.setAttribute('data-rv-unit', '');
        el.classList.add('rv');
        this.io!.observe(el);
      }
    }
  }

  private enter(entries: IntersectionObserverEntry[]): void {
    const els = entries
      .filter((e) => e.isIntersecting)
      .map((e) => e.target as HTMLElement)
      .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    els.forEach((el, i) => {
      this.io!.unobserve(el);
      el.style.setProperty('--rv-d', `${Math.min(i, STAGGER_MAX) * STAGGER_MS}ms`);
      el.classList.add('rv-in');
      // Drop the classes afterwards: a leftover transform would trap fixed
      // children (bottom sheets) and blur text on some screens.
      const done = () => {
        el.classList.remove('rv', 'rv-in');
        el.style.removeProperty('--rv-d');
      };
      const onEnd = (ev: AnimationEvent) => {
        if (ev.target !== el) return;
        el.removeEventListener('animationend', onEnd);
        done();
      };
      el.addEventListener('animationend', onEnd);
      setTimeout(done, 2000);
    });
  }
}
