import {
  AngularNodeAppEngine,
  createNodeRequestHandler,
  isMainModule,
  writeResponseToNodeResponse,
} from '@angular/ssr/node';
import express from 'express';
import { join } from 'node:path';
import { supabaseConfig } from './environments/supabase.config';

const browserDistFolder = join(import.meta.dirname, '../browser');

const app = express();
const angularApp = new AngularNodeAppEngine();

// Don't advertise the framework to scanners.
app.disable('x-powered-by');

/**
 * Security headers on every response.
 *
 * Angular's `autoCsp` build option can't be combined with SSR, so the whole
 * policy lives here: frame-ancestors (clickjacking) plus tight limits on where
 * scripts, images, frames and requests may come from.
 * The browser may reach the configured Supabase project (https for the API,
 * wss for Realtime) and nothing else. SUPABASE_URL overrides the config file.
 */
const SUPABASE = (process.env['SUPABASE_URL'] || supabaseConfig.url).match(/^https:\/\/[a-z0-9-]+\.supabase\.co/)?.[0] ?? '';
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'", // SSR event-replay and hydration scripts are inline
  "style-src 'self' 'unsafe-inline'", // Angular component styles and Leaflet positioning
  "img-src 'self' data: blob: https://tile.openstreetmap.org https://*.tile.openstreetmap.org",
  "font-src 'self'",
  `connect-src 'self'${SUPABASE ? ` ${SUPABASE} ${SUPABASE.replace('https://', 'wss://')}` : ''}`,
  'frame-src https://maps.google.com https://www.google.com', // keyless Google Maps embeds (maps.google.com redirects to www.google.com)
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  'upgrade-insecure-requests',
].join('; ');

app.use((_req, res, next) => {
  res.setHeader('Content-Security-Policy', CSP);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'geolocation=(self), camera=(), microphone=(), payment=(), usb=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  if (process.env['NODE_ENV'] === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains');
  }
  next();
});

/**
 * Serve static files from /browser
 */
app.use(
  express.static(browserDistFolder, {
    maxAge: '1y',
    index: false,
    redirect: false,
  }),
);

/**
 * Handle all other requests by rendering the Angular application.
 */
app.use((req, res, next) => {
  // Only pages are rendered; anything else is a 405, not a full SSR pass.
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.status(405).set('Allow', 'GET, HEAD').end();
    return;
  }
  angularApp
    .handle(req)
    .then((response) =>
      response ? writeResponseToNodeResponse(response, res) : next(),
    )
    .catch(next);
});

/**
 * Start the server if this module is the main entry point, or it is ran via PM2.
 * The server listens on the port defined by the `PORT` environment variable, or defaults to 4000.
 */
if (isMainModule(import.meta.url) || process.env['pm_id']) {
  const port = process.env['PORT'] || 4000;
  app.listen(port, (error) => {
    if (error) {
      throw error;
    }

    console.log(`Node Express server listening on http://localhost:${port}`);
  });
}

/**
 * Request handler used by the Angular CLI (for dev-server and during build) or Firebase Cloud Functions.
 */
export const reqHandler = createNodeRequestHandler(app);
