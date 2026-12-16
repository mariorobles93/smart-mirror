import { Pipe, inject, type PipeTransform } from '@angular/core';
import { SettingsService } from '../../core/config/settings.service';
import { convertSpeed, roundForDisplay, speedUnitFor, type SpeedUnit } from './units';

/**
 * `{{ windSpeed | speed }}` turns m/s into "18 km/h" or "11 mph" following `settings().units`.
 * Pass a unit (`| speed: 'mph'`) to override it. Null or not a number gives "--".
 */
@Pipe({ name: 'speed', pure: false })
export class SpeedPipe implements PipeTransform {
  readonly #settings = inject(SettingsService).settings;

  transform(metresPerSecond: number | null | undefined, unit?: SpeedUnit): string {
    if (
      metresPerSecond === null ||
      metresPerSecond === undefined ||
      !Number.isFinite(metresPerSecond)
    ) {
      return '--';
    }
    const u = unit ?? speedUnitFor(this.#settings().units);
    return `${roundForDisplay(convertSpeed(metresPerSecond, u))} ${u}`;
  }
}
