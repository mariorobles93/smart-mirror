import { provideHttpClient, withFetch } from '@angular/common/http';
import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter } from '@angular/router';
import { routes } from './app.routes';
import { provideSettings } from './core/config/settings.service';
import { provideKioskRecovery } from './core/offline';
import { provideProfile } from './features/profile/profile.service';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideHttpClient(withFetch()),
    provideKioskRecovery(),
    provideSettings(),
    provideProfile(),
    provideRouter(routes),
  ],
};
