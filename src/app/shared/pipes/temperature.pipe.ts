import { Pipe, inject, type PipeTransform } from '@angular/core';
import { SettingsService } from '../../core/config/settings.service';
import {
  convertTemperature,
  roundForDisplay,
  temperatureUnitFor,
  type TemperatureUnit,
} from './units';

/**
 * `{{ celsius | temperature }}` shows "21°C" or "70°F" following `settings().units`. Pass a unit
 * (`| temperature: 'F'`) to override it, for example for mixed preferences. Null or not a
 * number gives "--". Impure so it follows a settings change without a reload; the work is tiny.
 */
@Pipe({ name: 'temperature', pure: false })
export class TemperaturePipe implements PipeTransform {
  readonly #settings = inject(SettingsService).settings;

  transform(celsius: number | null | undefined, unit?: TemperatureUnit): string {
    if (celsius === null || celsius === undefined || !Number.isFinite(celsius)) return '--';
    const u = unit ?? temperatureUnitFor(this.#settings().units);
    return `${roundForDisplay(convertTemperature(celsius, u))}°${u}`;
  }
}
