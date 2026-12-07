import { InjectionToken, signal } from '@angular/core';
import type { DimApi } from '@contracts/services';

/**
 * Night dimming and burn-in shift for the whole mirror (CT-2 `DimApi`). F-03 provides the real
 * one; until then the mirror is at full brightness with no shift.
 */
export const DIM_API = new InjectionToken<DimApi>('DIM_API', {
  providedIn: 'root',
  factory: () => ({
    level: signal(0).asReadonly(),
    offset: signal({ x: 0, y: 0 }).asReadonly(),
  }),
});
