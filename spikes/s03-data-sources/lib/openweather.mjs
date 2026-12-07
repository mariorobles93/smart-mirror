// S-03 AC2: compare OpenWeather free 5-day/3-hour forecast with One Call 3.0. Pure; unit-tested.

export const FORECAST_URL = 'https://api.openweathermap.org/data/2.5/forecast';
export const ONECALL_URL = 'https://api.openweathermap.org/data/3.0/onecall';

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
 * Daily high/low from One Call 3.0.
 * @param {{ timezone_offset: number, daily: { dt: number, temp: { min: number, max: number } }[] }} onecall
 */
export function dailyFromOneCall(onecall) {
  return onecall.daily.map((d) => ({
    date: localDate(d.dt, onecall.timezone_offset),
    tempHigh: d.temp.max,
    tempLow: d.temp.min,
  }));
}

/**
 * Per-day difference (forecast-derived minus One Call) for days both cover fully.
 * @param {ReturnType<typeof dailyFromForecast>} fromForecast
 * @param {ReturnType<typeof dailyFromOneCall>} fromOneCall
 */
export function compareDaily(fromForecast, fromOneCall) {
  const oc = new Map(fromOneCall.map((d) => [d.date, d]));
  const rows = [];
  for (const f of fromForecast) {
    const o = oc.get(f.date);
    if (!o || f.partial) continue;
    rows.push({
      date: f.date,
      highDiff: Math.round((f.tempHigh - o.tempHigh) * 10) / 10,
      lowDiff: Math.round((f.tempLow - o.tempLow) * 10) / 10,
    });
  }
  const abs = (k) => rows.map((r) => Math.abs(r[k]));
  const mean = (xs) => {
    if (!xs.length) return undefined;
    const total = xs.reduce((a, b) => a + b, 0);
    return Math.round((total / xs.length) * 10) / 10;
  };
  return {
    rows,
    meanAbsHighDiff: mean(abs('highDiff')),
    meanAbsLowDiff: mean(abs('lowDiff')),
    maxAbsDiff: rows.length ? Math.max(...abs('highDiff'), ...abs('lowDiff')) : undefined,
  };
}

/**
 * Map One Call alerts to CT-1 WeatherAlert. One Call has no severity field, so severity is
 * taken from the alert tags or left "unknown".
 * @param {{ alerts?: { event: string, end: number, tags?: string[] }[] }} onecall
 */
export function alertsFromOneCall(onecall) {
  return (onecall.alerts ?? []).map((a) => ({
    event: a.event,
    severity: a.tags?.find((t) => /extreme|severe|moderate|minor/i.test(t)) ?? 'unknown',
    endsAt: new Date(a.end * 1000).toISOString(),
  }));
}

/**
 * Calls per day for /api/weather given the refresh interval and the number of mirrors/locations.
 * The proxy caches per location, so clients do not multiply calls.
 */
export function callsPerDay({ refreshMin, locations = 1, endpointsPerRefresh = 1 }) {
  return Math.ceil((24 * 60) / refreshMin) * locations * endpointsPerRefresh;
}
