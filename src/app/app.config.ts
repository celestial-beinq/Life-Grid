import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withComponentInputBinding, withInMemoryScrolling } from '@angular/router';
import { provideClientHydration, withEventReplay } from '@angular/platform-browser';

import { routes } from './app.routes';
import { SUPABASE_CONFIG } from './core/services/supabase.service';
import { supabaseConfig } from '../environments/supabase.config';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(
      routes,
      withComponentInputBinding(),
      withInMemoryScrolling({ anchorScrolling: 'enabled', scrollPositionRestoration: 'enabled' }),
    ),
    provideClientHydration(withEventReplay()),
    // Empty values (no project yet): the app shows no data and says it isn't connected.
    { provide: SUPABASE_CONFIG, useValue: supabaseConfig.url && supabaseConfig.key ? supabaseConfig : null },
  ],
};
