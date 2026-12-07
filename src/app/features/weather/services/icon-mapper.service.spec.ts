import { TestBed } from '@angular/core/testing';
import { readdirSync, readFileSync } from 'node:fs';
import {
  ALL_WEATHER_ICON_NAMES,
  FALLBACK_ICON,
  IconMapperService,
  WEATHER_ICON_SET,
  iconName,
  isNightAt,
  isNightIconCode,
} from './icon-mapper.service';

const BASE = 'assets/icons/weather/meteocons';
const ASSET_DIR = `public/${BASE}`;
const existsSync = (file: string): boolean =>
  readdirSync(ASSET_DIR, { recursive: true }).includes(file.slice(ASSET_DIR.length + 1));

describe('IconMapperService (W-04)', () => {
  let mapper: IconMapperService;

  beforeEach(() => {
    mapper = TestBed.inject(IconMapperService);
  });

  it('AC1: returns the clear-night icon for 800 at night', () => {
    expect(mapper.getIcon(800, true)).toBe(`${BASE}/clear-night.svg`);
    expect(mapper.getIcon(800, false)).toBe(`${BASE}/clear-day.svg`);
  });

  describe('AC2: every ID group maps to an icon', () => {
    const samples: [string, number, string, string][] = [
      ['2xx thunderstorm', 211, 'thunderstorms-day', 'thunderstorms-night'],
      ['2xx thunderstorm with rain', 201, 'thunderstorms-day-rain', 'thunderstorms-night-rain'],
      ['3xx drizzle', 300, 'overcast-day-drizzle', 'overcast-night-drizzle'],
      ['5xx rain', 500, 'partly-cloudy-day-rain', 'partly-cloudy-night-rain'],
      ['5xx freezing rain', 511, 'overcast-day-sleet', 'overcast-night-sleet'],
      ['6xx snow', 601, 'overcast-day-snow', 'overcast-night-snow'],
      ['6xx sleet', 611, 'overcast-day-sleet', 'overcast-night-sleet'],
      ['7xx fog', 741, 'fog-day', 'fog-night'],
      ['800 clear', 800, 'clear-day', 'clear-night'],
      ['80x few clouds', 801, 'partly-cloudy-day', 'partly-cloudy-night'],
      ['80x overcast', 804, 'overcast', 'overcast'],
    ];
    for (const [label, id, day, night] of samples) {
      it(`${label} (${id})`, () => {
        expect(iconName(id, false)).toBe(day);
        expect(iconName(id, true)).toBe(night);
      });
    }

    it('maps every documented OpenWeather ID to a non-fallback icon', () => {
      // prettier-ignore
      const ids = [200, 201, 202, 210, 211, 212, 221, 230, 231, 232, 300, 301, 302, 310, 311, 312,
        313, 314, 321, 500, 501, 502, 503, 504, 511, 520, 521, 522, 531, 600, 601, 602, 611, 612, 613,
        615, 616, 620, 621, 622, 701, 711, 721, 731, 741, 751, 761, 762, 771, 781, 800, 801, 802, 803,
        804];
      for (const id of ids) {
        for (const night of [false, true])
          expect(iconName(id, night), `${id}`).not.toBe(FALLBACK_ICON);
      }
    });

    it('maps atmosphere codes to their own icons', () => {
      expect(iconName(701, false)).toBe('mist');
      expect(iconName(711, true)).toBe('smoke');
      expect(iconName(721, true)).toBe('haze-night');
      expect(iconName(731, false)).toBe('dust-wind');
      expect(iconName(761, false)).toBe('dust-day');
      expect(iconName(762, false)).toBe('smoke-particles');
      expect(iconName(771, false)).toBe('wind');
      expect(iconName(781, true)).toBe('tornado');
    });
  });

  describe('AC3: unknown IDs', () => {
    for (const id of [0, 42, 100, 199, 900, 999, -1, Number.NaN, 800.5]) {
      it(`gives the fallback icon for ${id} without throwing`, () => {
        expect(() => mapper.getIcon(id, false)).not.toThrow();
        expect(mapper.getIcon(id, false)).toBe(`${BASE}/not-available.svg`);
      });
    }

    it('gives a new ID in a known group that group’s icon', () => {
      expect(iconName(299, true)).toBe('thunderstorms-night');
      expect(iconName(399, false)).toBe('overcast-day-drizzle');
      expect(iconName(599, false)).toBe('overcast-day-rain');
      expect(iconName(699, false)).toBe('overcast-day-snow');
      expect(iconName(799, true)).toBe('fog-night');
      expect(iconName(809, false)).toBe('overcast-day');
    });

    it('exposes the fallback URL for icons that fail to load', () => {
      expect(mapper.fallbackIcon).toBe(`${BASE}/not-available.svg`);
    });
  });

  describe('icon set', () => {
    it('can be swapped', () => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          {
            provide: WEATHER_ICON_SET,
            useValue: { basePath: '/other', extension: 'png', rename: { 'clear-day': 'sun' } },
          },
        ],
      });
      const other = TestBed.inject(IconMapperService);
      expect(other.getIcon(800, false)).toBe('/other/sun.png');
      expect(other.getIcon(800, true)).toBe('/other/clear-night.png');
    });

    it('has a file for every icon the mapping can return, visible on black', () => {
      expect(ALL_WEATHER_ICON_NAMES.length).toBeGreaterThan(20);
      for (const name of ALL_WEATHER_ICON_NAMES) {
        const file = `${ASSET_DIR}/${name}.svg`;
        expect(existsSync(file), file).toBe(true);
        expect(readFileSync(file, 'utf8'), file).not.toMatch(/#000\b|#000000\b|black/i);
      }
      expect(existsSync(`${ASSET_DIR}/LICENSE`)).toBe(true);
    });
  });

  describe('night', () => {
    it('reads the icon code suffix', () => {
      expect(isNightIconCode('01n')).toBe(true);
      expect(isNightIconCode('01d')).toBe(false);
      expect(isNightIconCode('')).toBe(false);
      expect(isNightIconCode(undefined)).toBe(false);
    });

    it('iconFor prefers an explicit night flag over the icon code', () => {
      const condition = { id: 800, main: 'Clear', description: 'clear sky', iconCode: '01d' };
      expect(mapper.iconFor(condition)).toBe(`${BASE}/clear-day.svg`);
      expect(mapper.iconFor(condition, true)).toBe(`${BASE}/clear-night.svg`);
    });

    const sunrise = '2026-12-07T07:30:00Z';
    const sunset = '2026-12-07T16:00:00Z';

    it('uses sunrise and sunset, not the suffix', () => {
      expect(isNightAt('2026-12-07T12:00:00Z', sunrise, sunset, '01n')).toBe(false);
      expect(isNightAt('2026-12-07T06:00:00Z', sunrise, sunset, '01d')).toBe(true);
      expect(isNightAt('2026-12-07T16:00:00Z', sunrise, sunset)).toBe(true);
      expect(isNightAt('2026-12-07T07:30:00Z', sunrise, sunset)).toBe(false);
    });

    it('works for forecast times on other days', () => {
      expect(isNightAt('2026-12-09T13:00:00Z', sunrise, sunset)).toBe(false);
      expect(isNightAt('2026-12-09T22:00:00Z', sunrise, sunset)).toBe(true);
      expect(isNightAt('2026-12-06T03:00:00Z', sunrise, sunset)).toBe(true);
    });

    it('handles time zone offsets', () => {
      expect(isNightAt('2026-12-07T13:00:00+01:00', sunrise, sunset)).toBe(false);
      expect(isNightAt('2026-12-07T18:00:00+01:00', sunrise, sunset)).toBe(true);
    });

    it('falls back to the icon code when sunrise or sunset is missing or invalid', () => {
      expect(isNightAt('2026-12-07T12:00:00Z', '', sunset, '01n')).toBe(true);
      expect(isNightAt('2026-12-07T12:00:00Z', sunrise, 'nope', '01d')).toBe(false);
      expect(isNightAt('2026-12-07T12:00:00Z', sunset, sunrise, '01n')).toBe(true);
      expect(isNightAt('not a time', sunrise, sunset, '01n')).toBe(true);
    });
  });
});
