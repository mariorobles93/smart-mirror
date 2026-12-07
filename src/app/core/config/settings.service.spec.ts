import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { LocalStore, MemoryStore } from '../storage/local-store';
import { DEFAULT_SETTINGS } from './settings-schema';
import { SETTINGS_STORAGE_KEY, SettingsService } from './settings.service';

const URL = '/api/settings';

/** Stands in for any widget that formats by the units setting. */
@Component({
  selector: 'app-test-temperature',
  template: `<span>{{ settings.settings().units === 'imperial' ? '68 °F' : '20 °C' }}</span>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TemperatureWidget {
  readonly settings = inject(SettingsService);
}

function setup(store = new MemoryStore()) {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: LocalStore, useValue: store },
    ],
  });
  return {
    store,
    service: TestBed.inject(SettingsService),
    http: TestBed.inject(HttpTestingController),
  };
}

function cached(store: MemoryStore): { settings: { units: string }; synced: boolean } {
  return JSON.parse(store.read(SETTINGS_STORAGE_KEY) ?? 'null');
}

describe('SettingsService', () => {
  it('starts with the defaults when nothing is saved', () => {
    const { service } = setup();
    expect(service.settings()).toEqual(DEFAULT_SETTINGS);
    expect(service.error()).toBeNull();
  });

  it('AC1: widgets update when units change, without a reload', async () => {
    const { service, http } = setup();
    const fixture = TestBed.createComponent(TemperatureWidget);
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('20 °C');

    service.update({ units: 'imperial' });
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('68 °F');

    const req = http.expectOne({ method: 'PUT', url: URL });
    expect(req.request.body.units).toBe('imperial');
    req.flush(req.request.body);
    http.verify();
  });

  it('AC2: an invalid value is rejected, the previous value kept, with an error message', () => {
    const { service, http, store } = setup();
    service.update({ refreshIntervals: { weatherMin: 0, newsMin: 30 } });

    expect(service.settings().refreshIntervals.weatherMin).toBe(15);
    expect(service.error()).toMatch(/Weather refresh interval/);
    expect(store.read(SETTINGS_STORAGE_KEY)).toBeNull();
    http.expectNone(URL);

    service.update({ units: 'imperial' });
    expect(service.error()).toBeNull();
    http.expectOne(URL).flush({});
  });

  it('AC3: saved settings are restored after a restart, even offline', async () => {
    const first = setup();
    first.service.update({ units: 'imperial', clockFormat: '12h' });
    first.http.expectOne(URL).flush({});
    await Promise.resolve();
    expect(cached(first.store).synced).toBe(true);

    const second = setup(first.store);
    expect(second.service.settings().units).toBe('imperial');
    expect(second.service.settings().clockFormat).toBe('12h');

    const loading = second.service.load();
    second.http.expectOne({ method: 'GET', url: URL }).error(new ProgressEvent('offline'));
    await loading;
    expect(second.service.settings().units).toBe('imperial');
  });

  it('adopts the proxy copy at start-up, normalised', async () => {
    const { service, http, store } = setup();
    const loading = service.load();
    http.expectOne({ method: 'GET', url: URL }).flush({ units: 'imperial', unknown: true });
    await loading;
    expect(service.settings()).toEqual({ ...DEFAULT_SETTINGS, units: 'imperial' });
    expect(cached(store).synced).toBe(true);
  });

  it('re-sends a change that never reached the proxy instead of overwriting it', async () => {
    const first = setup();
    first.service.update({ units: 'imperial' });
    first.http.expectOne(URL).error(new ProgressEvent('offline'));
    await Promise.resolve();
    expect(cached(first.store).synced).toBe(false);

    const second = setup(first.store);
    const loading = second.service.load();
    const req = second.http.expectOne({ method: 'PUT', url: URL });
    expect(req.request.body.units).toBe('imperial');
    req.flush(req.request.body);
    await loading;
    second.http.verify();
    expect(cached(second.store).synced).toBe(true);
  });

  it('ignores a slow start-up reply that arrives after a newer local change', async () => {
    const { service, http } = setup();
    const loading = service.load();
    service.update({ clockFormat: '12h' });
    http.expectOne({ method: 'GET', url: URL }).flush({ ...DEFAULT_SETTINGS, units: 'imperial' });
    await loading;
    expect(service.settings().clockFormat).toBe('12h');
    expect(service.settings().units).toBe('metric');
    http.expectOne({ method: 'PUT', url: URL }).flush({});
  });

  it('shows the proxy message when it refuses a change', async () => {
    const { service, http } = setup();
    service.update({ newsCountry: 'US' });
    http
      .expectOne(URL)
      .flush({ code: 'BAD_REQUEST', message: 'Nope.' }, { status: 400, statusText: 'Bad' });
    await Promise.resolve();
    expect(service.error()).toBe('Nope.');
  });

  it('falls back to defaults when the local cache is corrupted', () => {
    const store = new MemoryStore();
    store.write(SETTINGS_STORAGE_KEY, '{oops');
    expect(setup(store).service.settings()).toEqual(DEFAULT_SETTINGS);
  });
});
