import { RenderMode, ServerRoute } from '@angular/ssr';

/**
 * Public landing page is prerendered for speed and SEO. Everything else
 * depends on the signed-in user and live data, so it renders in the browser.
 */
export const serverRoutes: ServerRoute[] = [
  { path: '', renderMode: RenderMode.Prerender },
  { path: '**', renderMode: RenderMode.Client },
];
