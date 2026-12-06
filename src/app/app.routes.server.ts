import { RenderMode, ServerRoute } from '@angular/ssr';

export const serverRoutes: ServerRoute[] = [
  { path: '', renderMode: RenderMode.Prerender },
  { path: 'hospitals', renderMode: RenderMode.Prerender },
  { path: 'doctors', renderMode: RenderMode.Prerender },
  { path: 'records', renderMode: RenderMode.Prerender },
  { path: 'vaccinations', renderMode: RenderMode.Prerender },
  { path: 'medications', renderMode: RenderMode.Prerender },
  { path: 'blog', renderMode: RenderMode.Prerender },
  { path: 'consult', renderMode: RenderMode.Prerender },
  { path: '**', renderMode: RenderMode.Client },
];
