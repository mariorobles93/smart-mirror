#!/usr/bin/env node
// S-03 AC2: fetch both OpenWeather options for one location and compare daily high/low and alerts.
//   OPENWEATHER_API_KEY=... node spikes/s03-data-sources/compare-weather.mjs --lat 51.5 --lon -0.12
// The key is read from the environment only and is never written to the results file.
import { mkdir, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import {
  FORECAST_URL,
  ONECALL_URL,
  alertsFromOneCall,
  compareDaily,
  dailyFromForecast,
  dailyFromOneCall,
} from './lib/openweather.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const { values: args } = parseArgs({
  options: {
    lat: { type: 'string' },
    lon: { type: 'string' },
    units: { type: 'string', default: 'metric' },
    out: { type: 'string', default: join(here, 'results') },
  },
});
const key = process.env.OPENWEATHER_API_KEY;
if (!key || !args.lat || !args.lon) {
  console.error('Set OPENWEATHER_API_KEY and pass --lat and --lon.');
  process.exit(2);
}

async function get(base, extra) {
  const params = new URLSearchParams({
    lat: args.lat,
    lon: args.lon,
    units: args.units,
    ...extra,
    appid: key,
  });
  const res = await fetch(`${base}?${params}`, { signal: AbortSignal.timeout(20000) });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}

const forecast = await get(FORECAST_URL, {});
const onecall = await get(ONECALL_URL, { exclude: 'minutely' });

const result = {
  at: new Date().toISOString(),
  location: { lat: Number(args.lat), lon: Number(args.lon) },
  forecastStatus: forecast.status,
  onecallStatus: onecall.status,
  onecallMessage: onecall.status === 200 ? undefined : onecall.body?.message,
};
if (forecast.status === 200) result.forecastDaily = dailyFromForecast(forecast.body);
if (onecall.status === 200) {
  result.onecallDaily = dailyFromOneCall(onecall.body);
  result.alerts = alertsFromOneCall(onecall.body);
}
if (result.forecastDaily && result.onecallDaily) {
  result.comparison = compareDaily(result.forecastDaily, result.onecallDaily);
}

await mkdir(args.out, { recursive: true });
const file = join(args.out, `weather-${result.at.slice(0, 10)}.json`);
await writeFile(file, JSON.stringify(result, null, 2) + '\n');
const note = result.onecallMessage ? ` (${result.onecallMessage})` : '';
console.log(`forecast ${forecast.status}, onecall ${onecall.status}${note}`);
if (result.comparison) console.log(result.comparison);
console.log(`Saved ${file}`);
