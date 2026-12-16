import type { AppSettings } from '@contracts/models';
import {
  DEFAULT_SETTINGS,
  mergeSettings,
  normalizeSettings,
  validateSettings,
} from './settings-schema';

describe('settings schema', () => {
  it('accepts the defaults', () => {
    expect(validateSettings(DEFAULT_SETTINGS)).toEqual([]);
  });

  it.each<[string, Partial<AppSettings>, RegExp]>([
    ['refresh interval 0', { refreshIntervals: { weatherMin: 0, newsMin: 30 } }, /Weather refresh/],
    ['fractional interval', { refreshIntervals: { weatherMin: 15, newsMin: 2.5 } }, /News refresh/],
    ['latitude out of range', { location: { name: 'X', lat: 91, lon: 0 } }, /Latitude/],
    ['empty location name', { location: { name: ' ', lat: 0, lon: 0 } }, /Location name/],
    ['lower-case country', { newsCountry: 'gb' }, /country code/],
    ['bad dim time', { dim: { startTime: '25:00', endTime: '06:00', level: 0.3 } }, /start time/],
    ['dim level above 1', { dim: { startTime: '23:00', endTime: '06:00', level: 2 } }, /level/],
  ])('rejects %s with a readable message', (_, patch, message) => {
    const errors = validateSettings(mergeSettings(DEFAULT_SETTINGS, patch));
    expect(errors.join(' ')).toMatch(message);
  });

  it('rejects unknown units', () => {
    expect(validateSettings({ ...DEFAULT_SETTINGS, units: 'kelvin' })).toHaveLength(1);
  });

  it('accepts optional home settings and rejects malformed ones', () => {
    const home = { visibleEntityIds: ['light.hall'], favouriteIds: [], rooms: { a: 'Hall' } };
    expect(validateSettings({ ...DEFAULT_SETTINGS, home })).toEqual([]);
    expect(validateSettings({ ...DEFAULT_SETTINGS, home: { rooms: 1 } })).toHaveLength(1);
  });

  it('falls back to defaults for corrupted input', () => {
    expect(normalizeSettings('not an object')).toEqual(DEFAULT_SETTINGS);
    expect(normalizeSettings(null)).toEqual(DEFAULT_SETTINGS);
  });

  it('keeps valid fields, defaults missing or invalid ones and drops unknown keys', () => {
    const result = normalizeSettings({ units: 'imperial', clockFormat: 'sundial', extra: 1 });
    expect(result.units).toBe('imperial');
    expect(result.clockFormat).toBe(DEFAULT_SETTINGS.clockFormat);
    expect(result.newsLanguage).toBe(DEFAULT_SETTINGS.newsLanguage);
    expect('extra' in result).toBe(false);
  });

  it('never shares objects with the defaults', () => {
    const result = normalizeSettings(undefined);
    result.location.name = 'Changed';
    expect(DEFAULT_SETTINGS.location.name).toBe('London');
  });
});
