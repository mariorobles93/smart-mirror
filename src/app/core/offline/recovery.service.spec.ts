import { ErrorHandler } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BrowserRuntime } from './browser-runtime';
import {
  FatalError,
  isUnrecoverable,
  LAST_FATAL_RELOAD_KEY,
  msUntilNext,
  RecoveringErrorHandler,
  RECOVERY,
  RecoveryService,
} from './recovery.service';
import { FakeBrowserRuntime } from './testing';

/** F-02 AC2: the page reloads within 30 s of an unrecoverable error. */
const AC2_LIMIT_MS = 30_000;

describe('RecoveryService (F-02 AC2)', () => {
  let runtime: FakeBrowserRuntime;
  let service: RecoveryService;

  beforeEach(() => {
    // 08:00 local, far from the nightly reload.
    vi.useFakeTimers({ now: new Date(2026, 11, 6, 8, 0, 0) });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    runtime = new FakeBrowserRuntime();
    TestBed.configureTestingModule({
      providers: [
        { provide: BrowserRuntime, useValue: runtime },
        { provide: ErrorHandler, useClass: RecoveringErrorHandler },
      ],
    });
    service = TestBed.inject(RecoveryService);
    service.start();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('reloads within 30 s after an unrecoverable error reaches the ErrorHandler', () => {
    TestBed.inject(ErrorHandler).handleError(new FatalError('player state corrupt'));
    expect(service.pendingReload()).toBe('fatal-error');
    expect(runtime.reloads).toBe(0);

    vi.advanceTimersByTime(RECOVERY.reloadDelayMs);
    expect(runtime.reloads).toBe(1);
    expect(RECOVERY.reloadDelayMs).toBeLessThan(AC2_LIMIT_MS);
    expect(runtime.session.get(LAST_FATAL_RELOAD_KEY)).toBe(new Date().toISOString());
  });

  it('treats a failed lazy-chunk load as unrecoverable', () => {
    service.report(
      new TypeError('Failed to fetch dynamically imported module: http://x/chunk-ABC.js'),
    );
    vi.advanceTimersByTime(AC2_LIMIT_MS);
    expect(runtime.reloads).toBe(1);
  });

  it('only logs a single ordinary error', () => {
    service.report(new Error('one bad widget render'));
    vi.advanceTimersByTime(AC2_LIMIT_MS * 2);
    expect(service.pendingReload()).toBeNull();
    expect(runtime.reloads).toBe(0);
  });

  it('treats an error storm as unrecoverable', () => {
    for (let i = 0; i < RECOVERY.stormCount; i++) {
      service.report(new Error(`render failure ${i}`));
      vi.advanceTimersByTime(1_000);
    }
    expect(service.pendingReload()).toBe('error-storm');
    vi.advanceTimersByTime(AC2_LIMIT_MS);
    expect(runtime.reloads).toBe(1);
  });

  it('does not count errors spread out beyond the storm window', () => {
    for (let i = 0; i < RECOVERY.stormCount * 2; i++) {
      service.report(new Error('occasional'));
      vi.advanceTimersByTime(RECOVERY.stormWindowMs / (RECOVERY.stormCount - 1) + 1);
    }
    expect(runtime.reloads).toBe(0);
  });

  it('schedules one reload for many fatal errors', () => {
    for (let i = 0; i < 10; i++) service.report(new FatalError('again'));
    vi.advanceTimersByTime(AC2_LIMIT_MS);
    expect(runtime.reloads).toBe(1);
  });

  it('backs off (still under 30 s) when the last fatal reload was recent', () => {
    runtime.session.set(LAST_FATAL_RELOAD_KEY, new Date(Date.now() - 60_000).toISOString());
    service.report(new FatalError('still broken'));
    vi.advanceTimersByTime(RECOVERY.reloadDelayMs);
    expect(runtime.reloads).toBe(0);
    vi.advanceTimersByTime(RECOVERY.backoffDelayMs - RECOVERY.reloadDelayMs);
    expect(runtime.reloads).toBe(1);
    expect(RECOVERY.backoffDelayMs).toBeLessThan(AC2_LIMIT_MS);
  });

  it('reloads every night at 03:30 against slow leaks', () => {
    vi.advanceTimersByTime(msUntilNext(new Date(), 3, 30) - 1);
    expect(runtime.reloads).toBe(0);
    vi.advanceTimersByTime(1);
    expect(runtime.reloads).toBe(1);
    expect(service.pendingReload()).toBe('nightly');
  });

  it('cancels its timers on stop', () => {
    service.report(new FatalError('x'));
    service.stop();
    vi.advanceTimersByTime(24 * 60 * 60 * 1000);
    expect(runtime.reloads).toBe(0);
  });
});

describe('recovery helpers', () => {
  it('classifies errors', () => {
    expect(isUnrecoverable(new FatalError('x'))).toBe(true);
    expect(isUnrecoverable(new Error('Importing a module script failed.'))).toBe(true);
    expect(isUnrecoverable('ChunkLoadError: Loading chunk 3 failed')).toBe(true);
    expect(isUnrecoverable(new Error('Cannot read properties of undefined'))).toBe(false);
    expect(isUnrecoverable(42)).toBe(false);
  });

  it('computes the time to the next local hh:mm', () => {
    const at = (h: number, m: number) => new Date(2026, 11, 6, h, m, 0);
    expect(msUntilNext(at(3, 0), 3, 30)).toBe(30 * 60_000);
    expect(msUntilNext(at(3, 30), 3, 30)).toBe(24 * 60 * 60_000);
    expect(msUntilNext(at(23, 30), 3, 30)).toBe(4 * 60 * 60_000);
  });
});
