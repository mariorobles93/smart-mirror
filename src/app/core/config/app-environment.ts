import { InjectionToken } from '@angular/core';
import type { Environment } from '../../../environments/environment.model';
import { environment } from '../../../environments/environment';

/** Inject build-time settings through this token so tests can supply their own. */
export const APP_ENVIRONMENT = new InjectionToken<Environment>('APP_ENVIRONMENT', {
  providedIn: 'root',
  factory: () => environment,
});
