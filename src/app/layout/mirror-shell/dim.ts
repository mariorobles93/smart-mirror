import { InjectionToken, inject } from '@angular/core';
import type { DimApi } from '@contracts/services';
import { DimService } from '../../core/dim';

/**
 * Night dimming and burn-in shift for the whole mirror (CT-2 `DimApi`), provided by
 * `DimService` (F-03). Tests replace it with a fixed value.
 */
export const DIM_API = new InjectionToken<DimApi>('DIM_API', {
  providedIn: 'root',
  factory: () => inject(DimService),
});
