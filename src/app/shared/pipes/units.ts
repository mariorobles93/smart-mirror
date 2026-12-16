import type { AppSettings } from '@contracts/models';

/*
 * Unit conversion (W-05). Data over the wire is always metric: temperatures in °C and wind in
 * m/s (OpenWeather `units=metric`), so switching units never needs a new fetch. Conversions work
 * from the exact source value and round once, at display.
 */

export type TemperatureUnit = 'C' | 'F';
export type SpeedUnit = 'km/h' | 'mph' | 'm/s';

export const temperatureUnitFor = (units: AppSettings['units']): TemperatureUnit =>
  units === 'imperial' ? 'F' : 'C';

export const speedUnitFor = (units: AppSettings['units']): SpeedUnit =>
  units === 'imperial' ? 'mph' : 'km/h';

export function convertTemperature(celsius: number, unit: TemperatureUnit): number {
  return unit === 'F' ? (celsius * 9) / 5 + 32 : celsius;
}

export function convertSpeed(metresPerSecond: number, unit: SpeedUnit): number {
  if (unit === 'km/h') return metresPerSecond * 3.6;
  if (unit === 'mph') return metresPerSecond * 2.2369362920544;
  return metresPerSecond;
}

/** Whole numbers, and never "-0". */
export function roundForDisplay(n: number): number {
  const r = Math.round(n);
  return r === 0 ? 0 : r;
}
