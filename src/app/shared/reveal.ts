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
  '.table-frame', '.panel', '.card', '.card-lg', '[class*="card"]', 'article', '.emg > *', '.metric', '.widget', '.stage', '.rail',
  '.btn', '.seg', '.chip', '.tag', 'form', '.form-control', '.form-select', '.alert',
  'app-bar-chart', 'app-area-chart', 'app-hospital-map', 'app-bed-board', 'app-live-token', 'app-ticket',
].join(',');

type Variant = 'up' | 'down' | 'left' | 'right' | 'zoom' | 'pop' | 'write' | 'blur' | 'flip';
const VARIANTS = new Set<Variant>(['up', 'down', 'left', 'right', 'zoom', 'pop', 'write', 'blur', 'flip']);

/**
 * Pick an entrance by what the element is, so a page mixes styles:
 * headings write on, text comes into focus, media zooms, buttons pop,
 * controls drop in, metric tiles flip, and cards slide in from their own
 * side of the screen. Any element can choose with data-reveal="left" etc.
 */
function variantFor(el: HTMLElement): Variant {
  const chosen = el.dataset['reveal'] as Variant | undefined;
  if (chosen && VARIANTS.has(chosen)) return chosen;
  const tag = el.tagName;
  if (/^H[1-4]$/.test(tag)) return 'write';
  if (tag === 'P' || tag === 'UL' || tag === 'OL' || tag === 'DL' || tag === 'BLOCKQUOTE') return 'blur';
  if (el.matches('img, figure, .stage, .widget, app-bar-chart, app-area-chart, app-hospital-map')) return 'zoom';
  if (el.matches('.btn, .chip, .tag')) return 'pop';
  if (el.matches('.seg, .alert, form, .form-control, .form-select, table, .table-frame')) return 'down';
  if (el.matches('.metric')) return 'flip';
  // Cards and panels: slide in from the side of the screen they sit on.
  const r = el.getBoundingClientRect();
  const vw = window.innerWidth;
  if (r.width > vw * 0.6) return 'up';
  const mid = (r.left + r.width / 2) / vw;
  return mid < 0.42 ? 'left' : mid > 0.58 ? 'right' : 'up';
}

/** Never animated: chrome, overlays and anything that opts out. */
const EXCLUDE = 'nav, header, footer, aside, [role="dialog"], [role="tooltip"], .modal, .dropdown-menu, app-date-range, app-toast-stack, .visually-hidden, .marquee, [data-no-reveal]';

/** Delay between items that enter together; capped so the last waits at most 1.6s. */
const STAGGER_MS = 200;
const STAGGER_MAX = 8;
/** Must match the rv-in animation length in styles.css. */
const REVEAL_MS = 1600;

/**
 * Scroll-in reveal for every page: a mix of entrances (see variantFor), 1.6s ease-out,
 * staggered when several items enter at once. Plays as items scroll into view
 * and replays when they come back up from below. Elements are collected once
 * per navigation, so live updates (queues, triage) never re-animate. Skipped entirely under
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
  private plays = 0;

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
      // Trigger once an item is a little way up from the bottom edge, so the
      // motion happens where the eye is rather than at the very edge.
      this.io = new IntersectionObserver((entries) => this.onIntersect(entries), { rootMargin: '0px 0px -12% 0px', threshold: 0 });
    });
    this.router.events.pipe(filter((e) => e instanceof NavigationEnd)).subscribe(() => this.schedule());
  }

  private schedule(): void {
    this.zone.runOutsideAngular(() => {
      // Forget the previous page's elements (they are gone from the DOM).
      this.io?.disconnect();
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
        el.setAttribute('data-rv-v', variantFor(el));
        el.classList.add('rv');
      }
      root.querySelectorAll('[data-rv-unit]').forEach((el) => this.io!.observe(el));
    }
  }

  /**
   * Scrolling down, items animate in as they enter. Items that drop back
   * below the screen (scrolling up) quietly reset, so they play again on the
   * way down; items you've scrolled past stay put.
   */
  private onIntersect(entries: IntersectionObserverEntry[]): void {
    for (const e of entries) {
      if (e.isIntersecting) continue;
      const bottom = e.rootBounds?.bottom ?? window.innerHeight;
      if (e.boundingClientRect.top >= bottom) this.reset(e.target as HTMLElement);
    }
    const els = entries
      .filter((e) => e.isIntersecting)
      .map((e) => e.target as HTMLElement)
      .filter((el) => el.classList.contains('rv') && !el.classList.contains('rv-in'))
      .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    els.forEach((el, i) => this.play(el, Math.min(i, STAGGER_MAX) * STAGGER_MS));
  }

  private play(el: HTMLElement, delay: number): void {
    const token = String(++this.plays);
    el.dataset['rvPlay'] = token;
    el.style.setProperty('--rv-d', `${delay}ms`);
    el.classList.add('rv-in');
    // Drop the classes afterwards: a leftover transform would trap fixed
    // children (bottom sheets) and blur text on some screens. The token stops
    // a late timer from un-hiding an item that has since been reset.
    const done = () => {
      if (el.dataset['rvPlay'] !== token) return;
      el.removeEventListener('animationend', onEnd);
      el.classList.remove('rv', 'rv-in');
      el.style.removeProperty('--rv-d');
    };
    const onEnd = (ev: AnimationEvent) => {
      if (ev.target === el) done();
    };
    el.addEventListener('animationend', onEnd);
    setTimeout(done, delay + REVEAL_MS + 800);
  }

  private reset(el: HTMLElement): void {
    el.dataset['rvPlay'] = String(++this.plays);
    el.classList.remove('rv-in');
    el.style.removeProperty('--rv-d');
    el.classList.add('rv');
  }
}
