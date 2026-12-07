import type { AppSettings, ApiResult } from '@contracts/models';
import type { SettingsApi } from '@contracts/services';
import type { CommandName } from '@contracts/remote';
import { signal } from '@angular/core';

// Compile-time check that the app resolves the shared contracts package through @contracts/*.
describe('@contracts path alias', () => {
  it('lets app code implement contract interfaces', () => {
    const settings: AppSettings = {
      units: 'metric',
      clockFormat: '24h',
      location: { name: 'Home', lat: 0, lon: 0 },
      newsCountry: 'US',
      newsLanguage: 'en',
      newsCategories: [],
      refreshIntervals: { weatherMin: 15, newsMin: 30 },
      dim: { startTime: '22:00', endTime: '07:00', level: 0.5 },
    };
    const api: SettingsApi = { settings: signal(settings), update: () => undefined };
    const result: ApiResult<CommandName> = {
      data: 'weather.show',
      fetchedAt: new Date(0).toISOString(),
      stale: false,
    };
    expect(api.settings().units).toBe('metric');
    expect(result.fetchedAt).toBe('1970-01-01T00:00:00.000Z');
  });
});
