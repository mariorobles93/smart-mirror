import { Injectable, InjectionToken, inject } from '@angular/core';
import type { WeatherCondition } from '@contracts/models';
import type { IconMapper } from '@contracts/services';

/** Name of a weather icon, independent of the icon set (Meteocons file names). */
export type WeatherIconName = string;

/** Where an icon set's files live. Swap it by providing `WEATHER_ICON_SET`. */
export interface WeatherIconSet {
  /** URL folder of the icon files, without a trailing slash. */
  basePath: string;
  /** File extension, without the dot. */
  extension: string;
  /** Per-icon file name overrides, for sets that name their files differently. */
  rename?: Partial<Record<WeatherIconName, string>>;
}

/** Monochrome Meteocons (MIT, Bas Milius), vendored under public/. */
export const METEOCONS_MONOCHROME: WeatherIconSet = {
  basePath: 'assets/icons/weather/meteocons',
  extension: 'svg',
};

export const WEATHER_ICON_SET = new InjectionToken<WeatherIconSet>('WEATHER_ICON_SET', {
  providedIn: 'root',
  factory: () => METEOCONS_MONOCHROME,
});

/** Shown for any condition ID that is not a known OpenWeather group. */
export const FALLBACK_ICON: WeatherIconName = 'not-available';

type Variant = 'day' | 'night';
/** `{v}` is replaced with `day` or `night`. */
type Pattern = string;

/** Known OpenWeather condition IDs. https://openweathermap.org/weather-conditions */
const BY_ID: Readonly<Record<number, Pattern>> = {
  // 2xx thunderstorm
  200: 'thunderstorms-{v}-rain',
  201: 'thunderstorms-{v}-rain',
  202: 'thunderstorms-{v}-extreme-rain',
  210: 'thunderstorms-{v}',
  211: 'thunderstorms-{v}',
  212: 'thunderstorms-{v}-extreme',
  221: 'thunderstorms-{v}-extreme',
  230: 'thunderstorms-{v}-rain',
  231: 'thunderstorms-{v}-rain',
  232: 'thunderstorms-{v}-extreme-rain',
  // 3xx drizzle
  300: 'overcast-{v}-drizzle',
  301: 'overcast-{v}-drizzle',
  302: 'extreme-{v}-drizzle',
  310: 'overcast-{v}-drizzle',
  311: 'overcast-{v}-drizzle',
  312: 'extreme-{v}-drizzle',
  313: 'overcast-{v}-rain',
  314: 'extreme-{v}-rain',
  321: 'overcast-{v}-drizzle',
  // 5xx rain
  500: 'partly-cloudy-{v}-rain',
  501: 'overcast-{v}-rain',
  502: 'extreme-{v}-rain',
  503: 'extreme-{v}-rain',
  504: 'extreme-{v}-rain',
  511: 'overcast-{v}-sleet',
  520: 'partly-cloudy-{v}-rain',
  521: 'overcast-{v}-rain',
  522: 'extreme-{v}-rain',
  531: 'overcast-{v}-rain',
  // 6xx snow
  600: 'partly-cloudy-{v}-snow',
  601: 'overcast-{v}-snow',
  602: 'extreme-{v}-snow',
  611: 'overcast-{v}-sleet',
  612: 'partly-cloudy-{v}-sleet',
  613: 'overcast-{v}-sleet',
  615: 'partly-cloudy-{v}-sleet',
  616: 'overcast-{v}-sleet',
  620: 'partly-cloudy-{v}-snow',
  621: 'overcast-{v}-snow',
  622: 'extreme-{v}-snow',
  // 7xx atmosphere
  701: 'mist',
  711: 'smoke',
  721: 'haze-{v}',
  731: 'dust-wind',
  741: 'fog-{v}',
  751: 'dust-{v}',
  761: 'dust-{v}',
  762: 'smoke-particles',
  771: 'wind',
  781: 'tornado',
  // 800 clear, 80x clouds
  800: 'clear-{v}',
  801: 'partly-cloudy-{v}',
  802: 'partly-cloudy-{v}',
  803: 'overcast-{v}',
  804: 'overcast',
};

/** IDs OpenWeather adds later fall back to their group's icon (by the hundreds digit, 80x apart). */
const BY_GROUP: Readonly<Record<number, Pattern>> = {
  2: 'thunderstorms-{v}',
  3: 'overcast-{v}-drizzle',
  5: 'overcast-{v}-rain',
  6: 'overcast-{v}-snow',
  7: 'fog-{v}',
  8: 'overcast-{v}',
};

/** Every icon name the mapping can return, for the asset check. */
export const ALL_WEATHER_ICON_NAMES: readonly WeatherIconName[] = [
  ...new Set(
    [...Object.values(BY_ID), ...Object.values(BY_GROUP)].flatMap((p) =>
      (['day', 'night'] as const).map((v) => fill(p, v)),
    ),
  ),
  FALLBACK_ICON,
].sort();

/**
 * Maps OpenWeather condition IDs to monochrome weather icons with day and night variants (W-04).
 * Unknown IDs never throw: a new ID in a known group gets the group's icon, anything else the
 * fallback icon. The icon set is swappable through `WEATHER_ICON_SET`.
 */
@Injectable({ providedIn: 'root' })
export class IconMapperService implements IconMapper {
  readonly #set = inject(WEATHER_ICON_SET);

  /** URL of the fallback icon; use it when an icon fails to load (`(error)` on the `<img>`). */
  readonly fallbackIcon = this.url(FALLBACK_ICON);

  /** URL of the icon for an OpenWeather condition ID. */
  getIcon(conditionId: number, isNight: boolean): string {
    return this.url(iconName(conditionId, isNight));
  }

  /** URL of the icon for a condition; night from `isNight` if given, else from the icon code. */
  iconFor(condition: WeatherCondition, isNight?: boolean): string {
    return this.getIcon(condition.id, isNight ?? isNightIconCode(condition.iconCode));
  }

  private url(name: WeatherIconName): string {
    const file = this.#set.rename?.[name] ?? name;
    return `${this.#set.basePath}/${file}.${this.#set.extension}`;
  }
}

/** Icon name for an OpenWeather condition ID; the fallback for anything unknown. */
export function iconName(conditionId: number, isNight: boolean): WeatherIconName {
  if (!Number.isInteger(conditionId)) return FALLBACK_ICON;
  const group = conditionId >= 800 && conditionId < 900 ? 8 : Math.floor(conditionId / 100);
  const pattern = BY_ID[conditionId] ?? (conditionId >= 200 ? BY_GROUP[group] : undefined);
  return pattern ? fill(pattern, isNight ? 'night' : 'day') : FALLBACK_ICON;
}

/** True when OpenWeather's icon code ends in "n" (e.g. "01n"). */
export function isNightIconCode(iconCode: string | null | undefined): boolean {
  return /n$/i.test(iconCode?.trim() ?? '');
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Whether `time` is at night, from the location's sunrise and sunset (ISO 8601). Works for times
 * on other days too (forecasts): the time is compared with that day's daylight window, assuming
 * sunrise and sunset move little from day to day. If the times are missing or invalid, falls
 * back to the icon code's "d"/"n" suffix.
 */
export function isNightAt(
  time: string,
  sunrise: string | null | undefined,
  sunset: string | null | undefined,
  iconCode?: string,
): boolean {
  const t = Date.parse(time);
  const rise = Date.parse(sunrise ?? '');
  const set = Date.parse(sunset ?? '');
  const daylight = set - rise;
  if (Number.isNaN(t) || Number.isNaN(daylight) || daylight <= 0 || daylight >= DAY_MS) {
    return isNightIconCode(iconCode);
  }
  const sinceSunrise = (((t - rise) % DAY_MS) + DAY_MS) % DAY_MS;
  return sinceSunrise >= daylight;
}

function fill(pattern: Pattern, variant: Variant): WeatherIconName {
  return pattern.replace('{v}', variant);
}
