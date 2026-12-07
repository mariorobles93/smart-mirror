import type { AppSettings } from '@contracts/models';

/*
 * Settings defaults and validation (F-05), shared by the app and the proxy's /api/settings route.
 * Keep this file free of runtime imports and non-erasable TypeScript (no enums, no parameter
 * properties): the Node proxy loads it directly with Node's type stripping.
 */

/** Limits for refresh intervals, in whole minutes. */
export const REFRESH_MIN_MINUTES = 1;
export const REFRESH_MAX_MINUTES = 1440;

/** What a fresh mirror starts with, and what any missing or broken field falls back to. */
export const DEFAULT_SETTINGS: AppSettings = {
  units: 'metric',
  clockFormat: '24h',
  location: { name: 'London', lat: 51.5074, lon: -0.1278 },
  newsCountry: 'GB',
  newsLanguage: 'en',
  newsCategories: [],
  refreshIntervals: { weatherMin: 15, newsMin: 30 },
  dim: { startTime: '23:00', endTime: '06:00', level: 0.3 },
};

type Check = (value: unknown) => string[];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((v) => typeof v === 'string');
}

function inRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

function refreshError(label: string, value: unknown): string[] {
  return Number.isInteger(value) && inRange(value, REFRESH_MIN_MINUTES, REFRESH_MAX_MINUTES)
    ? []
    : [
        `${label} refresh interval must be a whole number of minutes from ${REFRESH_MIN_MINUTES} to ${REFRESH_MAX_MINUTES}.`,
      ];
}

/** One check per top-level key. Each returns readable messages, empty when the value is fine. */
const CHECKS: Record<keyof AppSettings, Check> = {
  units: (v) => (v === 'metric' || v === 'imperial' ? [] : ['Units must be metric or imperial.']),
  clockFormat: (v) => (v === '12h' || v === '24h' ? [] : ['Clock format must be 12h or 24h.']),
  location: (v) => {
    if (!isRecord(v)) return ['Location must have a name, latitude and longitude.'];
    const errors: string[] = [];
    if (typeof v['name'] !== 'string' || v['name'].trim() === '') {
      errors.push('Location name must not be empty.');
    }
    if (!inRange(v['lat'], -90, 90)) errors.push('Latitude must be between -90 and 90.');
    if (!inRange(v['lon'], -180, 180)) errors.push('Longitude must be between -180 and 180.');
    return errors;
  },
  newsCountry: (v) =>
    typeof v === 'string' && /^[A-Z]{2}$/.test(v)
      ? []
      : ['News country must be a two-letter country code such as GB or US.'],
  newsLanguage: (v) =>
    typeof v === 'string' && /^[a-z]{2}(-[A-Z]{2})?$/.test(v)
      ? []
      : ['News language must be a language code such as en or en-GB.'],
  newsCategories: (v) => (isStringArray(v) ? [] : ['News categories must be a list of names.']),
  refreshIntervals: (v) =>
    isRecord(v)
      ? [...refreshError('Weather', v['weatherMin']), ...refreshError('News', v['newsMin'])]
      : ['Refresh intervals must give weather and news minutes.'],
  dim: (v) => {
    if (!isRecord(v)) return ['Dimming must have a start time, end time and level.'];
    const errors: string[] = [];
    if (typeof v['startTime'] !== 'string' || !TIME.test(v['startTime'])) {
      errors.push('Dimming start time must be HH:MM (24-hour).');
    }
    if (typeof v['endTime'] !== 'string' || !TIME.test(v['endTime'])) {
      errors.push('Dimming end time must be HH:MM (24-hour).');
    }
    if (!inRange(v['level'], 0, 1)) errors.push('Dimming level must be between 0 and 1.');
    return errors;
  },
  home: (v) => {
    if (v === undefined) return [];
    const ok =
      isRecord(v) &&
      isStringArray(v['visibleEntityIds']) &&
      isStringArray(v['favouriteIds']) &&
      isRecord(v['rooms']) &&
      Object.values(v['rooms']).every((room) => typeof room === 'string');
    return ok ? [] : ['Home settings must list entity ids, favourites and rooms.'];
  },
};

const KEYS = Object.keys(CHECKS) as (keyof AppSettings)[];

/** Every problem with a full settings object, as messages for the owner. Empty means valid. */
export function validateSettings(candidate: unknown): string[] {
  if (!isRecord(candidate)) return ['Settings must be an object.'];
  return KEYS.flatMap((key) => CHECKS[key](candidate[key]));
}

/**
 * Turns whatever was stored (a corrupted file, an older version without newer keys) into usable
 * settings: each top-level field that is missing or invalid takes its default; unknown keys go.
 */
export function normalizeSettings(raw: unknown): AppSettings {
  const source = isRecord(raw) ? raw : {};
  const result: Record<string, unknown> = { ...structuredClone(DEFAULT_SETTINGS) };
  for (const key of KEYS) {
    const value = source[key];
    if (value !== undefined && CHECKS[key](value).length === 0) {
      result[key] = structuredClone(value);
    }
  }
  return result as unknown as AppSettings;
}

/** Applies a partial change: top-level keys are replaced whole, as `SettingsApi.update` says. */
export function mergeSettings(current: AppSettings, patch: Partial<AppSettings>): AppSettings {
  return { ...current, ...structuredClone(patch) };
}
