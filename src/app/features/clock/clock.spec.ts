import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { SettingsService } from '../../core/config/settings.service';
import { LocalStore, MemoryStore } from '../../core/storage/local-store';
import { MIRROR_LOCALE, supportedLocale } from './clock-source';
import { Clock, formatDate, formatTime, greetingFor } from './clock';

async function setup(start: Date, locale = 'en-GB') {
  vi.useFakeTimers();
  vi.setSystemTime(start);
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: LocalStore, useValue: new MemoryStore() },
      { provide: MIRROR_LOCALE, useValue: locale },
    ],
  });
  const fixture = TestBed.createComponent(Clock);
  await render(fixture);
  return { fixture, el: fixture.nativeElement as HTMLElement };
}

async function render(fixture: ComponentFixture<Clock>, ms = 0) {
  await vi.advanceTimersByTimeAsync(ms);
  fixture.detectChanges();
  await fixture.whenStable();
}

const text = (el: HTMLElement, id: string) =>
  el.querySelector(`[data-testid="${id}"]`)?.textContent?.replace(/\s+/g, ' ').trim();

describe('Clock', () => {
  afterEach(() => {
    vi.useRealTimers();
    TestBed.resetTestingModule();
  });

  it('AC1: at 08:05 shows the time in the chosen format and "Good morning"', async () => {
    const { fixture, el } = await setup(new Date(2026, 11, 7, 8, 5, 0));
    expect(text(el, 'time')).toBe('08:05');
    expect(text(el, 'greeting')).toBe('Good morning');

    TestBed.inject(SettingsService).update({ clockFormat: '12h' });
    await render(fixture);
    expect(text(el, 'time')).toMatch(/^8:05 ?am$/i);
    expect(text(el, 'period')?.toLowerCase()).toBe('am');
  });

  it('AC2: the date updates immediately when midnight passes', async () => {
    const { fixture, el } = await setup(new Date(2026, 11, 7, 23, 59, 59, 500));
    expect(text(el, 'date')).toBe(formatDate(new Date(2026, 11, 7), 'en-GB'));
    expect(text(el, 'date')).toContain('7 December 2026');

    await render(fixture, 600);
    expect(text(el, 'date')).toBe(formatDate(new Date(2026, 11, 8), 'en-GB'));
    expect(text(el, 'date')).toContain('Tuesday');
    expect(text(el, 'time')).toBe('00:00');
  });

  it('AC3: the date uses the configured locale', async () => {
    const { el } = await setup(new Date(2026, 11, 7, 8, 5), 'de-DE');
    expect(text(el, 'date')).toBe('Montag, 7. Dezember 2026');
  });

  it('follows a jump of the device clock (NTP correction) within a second', async () => {
    const { fixture, el } = await setup(new Date(2026, 11, 7, 10, 0, 0));
    vi.setSystemTime(new Date(2026, 11, 7, 10, 7, 30));
    await render(fixture, 1010);
    expect(text(el, 'time')).toBe('10:07');
  });

  it('stops ticking when destroyed', async () => {
    const { fixture } = await setup(new Date(2026, 11, 7, 10, 0, 0));
    fixture.destroy();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('greetingFor', () => {
  it('switches at the boundaries', () => {
    const at = (h: number, m: number) => greetingFor(new Date(2026, 0, 1, h, m));
    expect(at(4, 59)).toBe('Good evening');
    expect(at(5, 0)).toBe('Good morning');
    expect(at(11, 59)).toBe('Good morning');
    expect(at(12, 0)).toBe('Good afternoon');
    expect(at(17, 59)).toBe('Good afternoon');
    expect(at(18, 0)).toBe('Good evening');
    expect(at(0, 0)).toBe('Good evening');
  });
});

describe('formatting', () => {
  const d = new Date(2026, 2, 29, 13, 7);

  it('formats 24h and 12h times', () => {
    expect(formatTime(d, '24h', 'en-GB')).toEqual({ time: '13:07', period: '' });
    const twelve = formatTime(d, '12h', 'en-US');
    expect(twelve.time).toBe('1:07');
    expect(twelve.period).toBe('PM');
  });

  it('formats the date in the locale', () => {
    expect(formatDate(d, 'en-US')).toBe('Sunday, March 29, 2026');
    expect(formatDate(d, 'fr-FR')).toBe('dimanche 29 mars 2026');
  });

  it('uses local wall time across a DST change', () => {
    // Formatting reads local fields from the Date, so it follows the zone's DST rules.
    const local = new Date(2026, 2, 29, 3, 30);
    expect(formatTime(local, '24h', 'en-GB').time).toBe(
      `${String(local.getHours()).padStart(2, '0')}:30`,
    );
  });

  it('falls back to en-US for a missing or malformed locale', () => {
    expect(supportedLocale(undefined)).toBe('en-US');
    expect(supportedLocale('not a locale!')).toBe('en-US');
    expect(supportedLocale('de-DE')).toBe('de-DE');
  });
});
