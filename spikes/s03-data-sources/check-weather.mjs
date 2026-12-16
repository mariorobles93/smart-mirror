#!/usr/bin/env node
// S-03 AC2 (optional live check): call the free OpenWeather 2.5 endpoints for one location and
// derive daily high/low from the 3-hour forecast, as W-03 will. Free plan only; no One Call.
//   OPENWEATHER_API_KEY=... node spikes/s03-data-sources/check-weather.mjs --lat=51.5 --lon=-0.12
// The key is read from the environment only and is never written to the results file.
import { mkdir, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { CURRENT_URL, FORECAST_URL, dailyFromForecast } from './lib/openweather.mjs';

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
  console.error(
    'Set OPENWEATHER_API_KEY and pass --lat and --lon (write negatives as --lon=-0.12).',
  );
  process.exit(2);
}

async function get(base) {
  const params = new URLSearchParams({
    lat: args.lat,
    lon: args.lon,
    units: args.units,
    appid: key,
  });
  const res = await fetch(`${base}?${params}`, { signal: AbortSignal.timeout(20000) });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}

const current = await get(CURRENT_URL);
const forecast = await get(FORECAST_URL);

const result = {
  at: new Date().toISOString(),
  location: { lat: Number(args.lat), lon: Number(args.lon) },
  currentStatus: current.status,
  forecastStatus: forecast.status,
  message: current.status === 200 ? forecast.body?.message : current.body?.message,
};
if (forecast.status === 200) {
  result.forecastSteps = forecast.body.list?.length;
  result.daily = dailyFromForecast(forecast.body);
}

await mkdir(args.out, { recursive: true });
const file = join(args.out, `weather-${result.at.slice(0, 10)}.json`);
await writeFile(file, JSON.stringify(result, null, 2) + '\n');
const note = result.message ? ` (${result.message})` : '';
console.log(`current ${current.status}, forecast ${forecast.status}${note}`);
if (result.daily) console.table(result.daily);
console.log(`Saved ${file}`);
