import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { DOCUMENT } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { SettingsService } from '../config/settings.service';
import { LocalStore, MemoryStore } from '../storage/local-store';
import {
  DIM_NOW,
  DIM_RANDOM,
  DIM_TIME_ZONE,
  DimService,
  IDLE_BRIGHTNESS,
  IDLE_DIM_AFTER_MS,
  MAX_SHIFT_PX,
  SCHEDULE_CHECK_MS,
  SHIFT_INTERVAL_MS,
  inWindow,
  parseMinutes,
  scheduledDimming,
  wallMinutes,
} from './dim.service';

const NIGHT = { startTime: '22:00', endTime: '06:00', level: 0.3 };

function setup(start: Date, opts: { random?: () => number; timeZone?: string } = {}) {
  vi.useFakeTimers();
  vi.setSystemTime(start);
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: LocalStore, useValue: new MemoryStore() },
      { provide: DIM_NOW, useValue: () => new Date() },
      ...(opts.random ? [{ provide: DIM_RANDOM, useValue: opts.random }] : []),
      ...(opts.timeZone ? [{ provide: DIM_TIME_ZONE, useValue: opts.timeZone }] : []),
    ],
  });
  TestBed.inject(SettingsService).update({ dim: NIGHT });
  return TestBed.inject(DimService);
}

describe('DimService', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
  });

  it('AC1: every 5 minutes the mirror shifts by up to ±10 px', () => {
    const values = [0, 0.999, 0.5, 0.25, 1 - 1e-9, 0.75];
    let i = 0;
    const dim = setup(new Date(2026, 11, 7, 12, 0), { random: () => values[i++ % values.length] });
    expect(dim.offset()).toEqual({ x: 0, y: 0 });

    vi.advanceTimersByTime(SHIFT_INTERVAL_MS - 1);
    expect(dim.offset()).toEqual({ x: 0, y: 0 });

    const seen: { x: number; y: number }[] = [];
    for (let n = 0; n < 3; n++) {
      vi.advanceTimersByTime(SHIFT_INTERVAL_MS);
      seen.push(dim.offset());
    }
    expect(seen[0]).toEqual({ x: -MAX_SHIFT_PX, y: MAX_SHIFT_PX });
    for (const { x, y } of seen) {
      expect(Math.abs(x)).toBeLessThanOrEqual(MAX_SHIFT_PX);
      expect(Math.abs(y)).toBeLessThanOrEqual(MAX_SHIFT_PX);
      expect(Number.isInteger(x) && Number.isInteger(y)).toBe(true);
    }
  });

  it('always moves, even when the random pick repeats', () => {
    const dim = setup(new Date(2026, 11, 7, 12, 0), { random: () => 0.5 });
    vi.advanceTimersByTime(SHIFT_INTERVAL_MS);
    const first = dim.offset();
    vi.advanceTimersByTime(SHIFT_INTERVAL_MS);
    expect(dim.offset()).not.toEqual(first);
  });

  it('never shifts further than ±10 px over many intervals', () => {
    const dim = setup(new Date(2026, 11, 7, 12, 0));
    for (let n = 0; n < 200; n++) {
      vi.advanceTimersByTime(SHIFT_INTERVAL_MS);
      expect(Math.abs(dim.offset().x)).toBeLessThanOrEqual(MAX_SHIFT_PX);
      expect(Math.abs(dim.offset().y)).toBeLessThanOrEqual(MAX_SHIFT_PX);
    }
  });

  it('AC2: entering the 22:00–06:00 window drops brightness to the configured level', () => {
    const dim = setup(new Date(2026, 11, 7, 21, 59, 50));
    expect(dim.level()).toBe(0);

    vi.advanceTimersByTime(SCHEDULE_CHECK_MS);
    expect(1 - dim.level()).toBeCloseTo(NIGHT.level);
  });

  it('AC3: leaving the window restores full brightness', () => {
    const dim = setup(new Date(2026, 11, 8, 5, 59, 50));
    expect(1 - dim.level()).toBeCloseTo(NIGHT.level);

    vi.advanceTimersByTime(SCHEDULE_CHECK_MS);
    expect(dim.level()).toBe(0);
  });

  it('follows a settings change at once', () => {
    const dim = setup(new Date(2026, 11, 7, 23, 0));
    TestBed.inject(SettingsService).update({ dim: { ...NIGHT, level: 0.6 } });
    expect(1 - dim.level()).toBeCloseTo(0.6);
    TestBed.inject(SettingsService).update({
      dim: { startTime: '01:00', endTime: '05:00', level: 0.6 },
    });
    expect(dim.level()).toBe(0);
  });

  it('dims after 15 minutes without input and wakes on input', () => {
    const dim = setup(new Date(2026, 11, 7, 12, 0));
    vi.advanceTimersByTime(IDLE_DIM_AFTER_MS - 1);
    expect(dim.level()).toBe(0);
    vi.advanceTimersByTime(1);
    expect(dim.level()).toBeCloseTo(1 - IDLE_BRIGHTNESS);

    TestBed.inject(DOCUMENT).dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }));
    expect(dim.level()).toBe(0);
  });

  it('keeps the stronger of night and idle dimming', () => {
    const dim = setup(new Date(2026, 11, 7, 23, 0));
    vi.advanceTimersByTime(IDLE_DIM_AFTER_MS);
    expect(1 - dim.level()).toBeCloseTo(NIGHT.level);
  });

  it('reads the window on the configured time zone when it differs from the device', () => {
    // 22:30 UTC is 23:30 in Berlin (winter): inside 22:00–06:00 both ways, but 21:30 UTC is
    // 22:30 in Berlin, so only the Berlin wall clock is in the window.
    const at = new Date(Date.UTC(2026, 11, 7, 21, 30));
    expect(wallMinutes(at, 'Europe/Berlin')).toBe(22 * 60 + 30);
    expect(wallMinutes(at, 'UTC')).toBe(21 * 60 + 30);
    expect(scheduledDimming(at, NIGHT, 'Europe/Berlin')).toBeCloseTo(0.7);
    expect(scheduledDimming(at, NIGHT, 'UTC')).toBe(0);

    const dim = setup(at, { timeZone: 'Europe/Berlin' });
    expect(1 - dim.level()).toBeCloseTo(NIGHT.level);
  });

  it('stops its timers and listeners when destroyed', () => {
    setup(new Date(2026, 11, 7, 12, 0));
    TestBed.resetTestingModule();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('night window', () => {
  it('handles a window that crosses midnight', () => {
    const start = 22 * 60;
    const end = 6 * 60;
    expect(inWindow(21 * 60 + 59, start, end)).toBe(false);
    expect(inWindow(22 * 60, start, end)).toBe(true);
    expect(inWindow(0, start, end)).toBe(true);
    expect(inWindow(5 * 60 + 59, start, end)).toBe(true);
    expect(inWindow(6 * 60, start, end)).toBe(false);
  });

  it('handles a same-day window and an empty one', () => {
    expect(inWindow(13 * 60, 12 * 60, 14 * 60)).toBe(true);
    expect(inWindow(14 * 60, 12 * 60, 14 * 60)).toBe(false);
    expect(inWindow(12 * 60, 12 * 60, 12 * 60)).toBe(false);
  });

  it('uses wall-clock time, so a DST change inside the window does not matter', () => {
    // Europe/London leaves BST at 02:00 on 25 Oct 2026; 01:30 happens twice and both are in.
    const first = new Date(Date.UTC(2026, 9, 25, 0, 30)); // 01:30 BST
    const second = new Date(Date.UTC(2026, 9, 25, 1, 30)); // 01:30 GMT
    for (const at of [first, second]) {
      expect(wallMinutes(at, 'Europe/London')).toBe(90);
      expect(scheduledDimming(at, NIGHT, 'Europe/London')).toBeCloseTo(0.7);
    }
    // 06:00 GMT the same morning ends the window even though the day was 25 hours long.
    expect(scheduledDimming(new Date(Date.UTC(2026, 9, 25, 6, 0)), NIGHT, 'Europe/London')).toBe(0);
  });

  it('parses HH:MM and ignores malformed times', () => {
    expect(parseMinutes('06:30')).toBe(390);
    expect(parseMinutes('24:00')).toBeNull();
    expect(parseMinutes('7:00')).toBeNull();
    expect(scheduledDimming(new Date(2026, 0, 1, 23, 0), { ...NIGHT, endTime: 'x' })).toBe(0);
  });
});
