import { RenderMode, ServerRoute } from '@angular/ssr';

export const serverRoutes: ServerRoute[] = [
  { path: '', renderMode: RenderMode.Prerender },
  { path: 'hospitals', renderMode: RenderMode.Prerender },
  { path: 'doctors', renderMode: RenderMode.Prerender },
  { path: 'queue', renderMode: RenderMode.Client },
  { path: '**', renderMode: RenderMode.Client },
];
