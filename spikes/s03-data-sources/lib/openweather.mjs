// S-03 AC2: OpenWeather free plan only (2.5 current weather + 5-day/3-hour forecast). Pure; unit-tested.
// No paid plan and no One Call 3.0: see decision 0004.

export const FORECAST_URL = 'https://api.openweathermap.org/data/2.5/forecast';
export const CURRENT_URL = 'https://api.openweathermap.org/data/2.5/weather';

/** Local calendar date (YYYY-MM-DD) of a unix time, given the location's UTC offset in seconds. */
export function localDate(unixSec, offsetSec) {
  return new Date((unixSec + offsetSec) * 1000).toISOString().slice(0, 10);
}

/**
 * Daily high/low from 5-day/3-hour buckets (W-03 on the free plan). Uses temp_max/temp_min of
 * each bucket, grouped by local date. Days with fewer than 8 buckets are flagged partial: their
 * extremes may be missed.
 * @param {{ city: { timezone: number }, list: { dt: number, main: { temp_min: number, temp_max: number } }[] }} forecast
 */
export function dailyFromForecast(forecast) {
  const offset = forecast.city.timezone;
  /** @type {Map<string, { date: string, tempHigh: number, tempLow: number, buckets: number }>} */
  const days = new Map();
  for (const b of forecast.list) {
    const date = localDate(b.dt, offset);
    const d = days.get(date) ?? { date, tempHigh: -Infinity, tempLow: Infinity, buckets: 0 };
    d.tempHigh = Math.max(d.tempHigh, b.main.temp_max);
    d.tempLow = Math.min(d.tempLow, b.main.temp_min);
    d.buckets++;
    days.set(date, d);
  }
  return [...days.values()].map((d) => ({ ...d, partial: d.buckets < 8 }));
}

/**
 * Calls per day for /api/weather given the refresh interval and the number of mirrors/locations.
 * The proxy caches per location, so clients do not multiply calls.
 */
export function callsPerDay({ refreshMin, locations = 1, endpointsPerRefresh = 1 }) {
  return Math.ceil((24 * 60) / refreshMin) * locations * endpointsPerRefresh;
}
