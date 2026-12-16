import { TestBed } from '@angular/core/testing';
import { BrowserRuntime } from './browser-runtime';
import { ConnectivityService, OFFLINE_RETRY_MS } from './connectivity.service';
import { FakeBrowserRuntime } from './testing';

describe('ConnectivityService (F-02 AC3)', () => {
  let runtime: FakeBrowserRuntime;

  function setup(onlineAtBoot: boolean): ConnectivityService {
    runtime = new FakeBrowserRuntime();
    runtime.online = onlineAtBoot;
    TestBed.configureTestingModule({ providers: [{ provide: BrowserRuntime, useValue: runtime }] });
    const service = TestBed.inject(ConnectivityService);
    service.start();
    return service;
  }

  beforeEach(() => vi.useFakeTimers({ now: new Date('2026-12-06T08:00:00Z') }));
  afterEach(() => vi.useRealTimers());

  it('reports online at boot when the network is up, and does not poll', () => {
    const service = setup(true);
    expect(service.online()).toBe(true);
    vi.advanceTimersByTime(5 * OFFLINE_RETRY_MS);
    expect(service.retries()).toBe(0);
  });

  it('given no network at boot, reports offline and retries every 60 seconds', () => {
    const service = setup(false);
    expect(service.online()).toBe(false);

    vi.advanceTimersByTime(OFFLINE_RETRY_MS - 1);
    expect(service.retries()).toBe(0);
    vi.advanceTimersByTime(1);
    expect(service.retries()).toBe(1);
    expect(service.lastRetryAt()).toBe('2026-12-06T08:01:00.000Z');
    vi.advanceTimersByTime(OFFLINE_RETRY_MS);
    expect(service.retries()).toBe(2);
    expect(service.online()).toBe(false);
  });

  it('notices a network that comes back on a retry, even without an online event', () => {
    const service = setup(false);
    runtime.online = true; // no event fired
    vi.advanceTimersByTime(OFFLINE_RETRY_MS);
    expect(service.online()).toBe(true);
    expect(service.retries()).toBe(0);
    vi.advanceTimersByTime(3 * OFFLINE_RETRY_MS);
    expect(service.retries()).toBe(0);
  });

  it('follows Wi-Fi that connects late or drops (online/offline events)', () => {
    const service = setup(false);
    vi.advanceTimersByTime(OFFLINE_RETRY_MS * 2);
    runtime.setOnline(true);
    expect(service.online()).toBe(true);
    expect(service.retries()).toBe(0);

    runtime.setOnline(false);
    expect(service.online()).toBe(false);
    vi.advanceTimersByTime(OFFLINE_RETRY_MS);
    expect(service.retries()).toBe(1);
  });

  it('start is idempotent and stop releases listeners and timers', () => {
    const service = setup(false);
    service.start();
    expect(runtime.listenerCount).toBe(1);
    service.stop();
    expect(runtime.listenerCount).toBe(0);
    vi.advanceTimersByTime(OFFLINE_RETRY_MS * 3);
    expect(service.retries()).toBe(0);
  });
});
