import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { AppSettings } from '@contracts/models';
import { SettingsService } from '../../core/config/settings.service';
import { DEFAULT_SETTINGS } from '../../core/config/settings-schema';
import { ClockTimePipe, formatClockTime } from './clock-time.pipe';
import { SpeedPipe } from './speed.pipe';
import { TemperaturePipe } from './temperature.pipe';
import { convertSpeed, convertTemperature } from './units';

@Component({
  imports: [TemperaturePipe, SpeedPipe, ClockTimePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="temp">{{ temp() | temperature }}</span>
    <span class="wind">{{ wind() | speed }}</span>
    <span class="time">{{ time() | clockTime: 'UTC' }}</span>
  `,
})
class Host {
  readonly temp = signal<number | null>(21.5);
  readonly wind = signal<number | null>(5);
  readonly time = signal('2026-12-07T19:05:00Z');
}

function setup(patch: Partial<AppSettings> = {}) {
  const settings = signal<AppSettings>({ ...DEFAULT_SETTINGS, ...patch });
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: SettingsService, useValue: { settings, update: () => undefined } },
    ],
  });
  const fixture = TestBed.createComponent(Host);
  fixture.detectChanges();
  const text = (sel: string) =>
    (fixture.nativeElement as HTMLElement).querySelector(sel)?.textContent?.trim();
  return { fixture, settings, text, http: TestBed.inject(HttpTestingController) };
}

describe('unit and time pipes', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('AC1: imperial shows °F and mph in a widget', () => {
    const { text } = setup({ units: 'imperial' });
    expect(text('.temp')).toBe('71°F');
    expect(text('.wind')).toBe('11 mph');
  });

  it('metric shows °C and km/h', () => {
    const { text } = setup({ units: 'metric' });
    expect(text('.temp')).toBe('22°C');
    expect(text('.wind')).toBe('18 km/h');
  });

  it('AC2: the 24h clock shows no AM/PM; the 12h clock does', async () => {
    const { text, settings, fixture } = setup({ clockFormat: '24h' });
    expect(text('.time')).toBe('19:05');
    expect(text('.time')).not.toMatch(/am|pm/i);

    settings.update((s) => ({ ...s, clockFormat: '12h' }));
    await fixture.whenStable();
    expect(text('.time')).toMatch(/7:05\s?PM/i);
  });

  it('AC3: switching units converts in place with no API call', async () => {
    const { text, settings, fixture, http } = setup({ units: 'metric' });
    expect(text('.temp')).toBe('22°C');

    settings.update((s) => ({ ...s, units: 'imperial' }));
    await fixture.whenStable();
    expect(text('.temp')).toBe('71°F');
    expect(text('.wind')).toBe('11 mph');
    http.verify(); // no request of any kind
  });

  it('a unit argument overrides the setting (°C with mph)', () => {
    setup({ units: 'metric' });
    const temp = TestBed.runInInjectionContext(() => new TemperaturePipe());
    const speed = TestBed.runInInjectionContext(() => new SpeedPipe());
    expect(temp.transform(21.5)).toBe('22°C');
    expect(speed.transform(5, 'mph')).toBe('11 mph');
    expect(temp.transform(21.5, 'F')).toBe('71°F');
  });

  it('rounds once from the exact value, never from an already rounded one', () => {
    setup({ units: 'imperial' });
    const temp = TestBed.runInInjectionContext(() => new TemperaturePipe());
    // 21.5 °C is 70.7 °F -> 71. Rounding first (22 °C) would give 72 °F.
    expect(temp.transform(21.5)).toBe('71°F');
    expect(temp.transform(-0.2, 'C')).toBe('0°C'); // no "-0"
    expect(convertTemperature(100, 'F')).toBe(212);
    expect(convertSpeed(10, 'km/h')).toBe(36);
  });

  it('shows "--" for missing values', () => {
    setup();
    const temp = TestBed.runInInjectionContext(() => new TemperaturePipe());
    const speed = TestBed.runInInjectionContext(() => new SpeedPipe());
    const time = TestBed.runInInjectionContext(() => new ClockTimePipe());
    expect(temp.transform(null)).toBe('--');
    expect(speed.transform(Number.NaN)).toBe('--');
    expect(time.transform('not a date')).toBe('--');
    expect(time.transform(undefined)).toBe('--');
  });

  it('formats in the given time zone, and ignores a bad one', () => {
    setup({ clockFormat: '24h' });
    const time = TestBed.runInInjectionContext(() => new ClockTimePipe());
    expect(time.transform('2026-12-07T19:05:00Z', 'Asia/Tokyo')).toBe('04:05');
    expect(time.transform('2026-12-07T19:05:00Z', 'Not/AZone')).toBe(
      formatClockTime(new Date('2026-12-07T19:05:00Z'), '24h', 'en-US'),
    );
  });
});
