import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { LocalStore, MemoryStore } from '../../core/storage/local-store';
import { DEFAULT_PROFILE } from './profile-schema';
import { PROFILE_STORAGE_KEY, ProfileService } from './profile.service';

const URL = '/api/profile';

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
    service: TestBed.inject(ProfileService),
    http: TestBed.inject(HttpTestingController),
  };
}

function cached(store: MemoryStore): { profile: { topics: string[] }; synced: boolean } {
  return JSON.parse(store.read(PROFILE_STORAGE_KEY) ?? 'null');
}

describe('ProfileService', () => {
  it('starts with an empty profile (V1 behaviour) when nothing is saved', () => {
    const { service } = setup();
    expect(service.profile()).toEqual(DEFAULT_PROFILE);
    expect(service.error()).toBeNull();
  });

  it('AC1: an added topic is still there after a restart, even offline', async () => {
    const first = setup();
    first.service.update({ topics: ['Formula 1'] });
    const req = first.http.expectOne({ method: 'PUT', url: URL });
    expect(req.request.body.topics).toEqual(['Formula 1']);
    req.flush(req.request.body);
    await Promise.resolve();
    expect(cached(first.store)).toEqual({
      profile: expect.objectContaining({ topics: ['Formula 1'] }),
      synced: true,
    });

    const second = setup(first.store);
    expect(second.service.profile().topics).toEqual(['Formula 1']);
    const loading = second.service.load();
    second.http.expectOne({ method: 'GET', url: URL }).error(new ProgressEvent('offline'));
    await loading;
    expect(second.service.profile().topics).toEqual(['Formula 1']);
  });

  it('AC3: a duplicate entry is rejected with a message and the profile kept', () => {
    const { service, http, store } = setup();
    service.update({ topics: ['Formula 1'] });
    http.expectOne(URL).flush({});

    service.update({ topics: ['Formula 1', 'formula 1 '] });
    expect(service.error()).toBe('Topics already contains “formula 1”.');
    expect(service.profile().topics).toEqual(['Formula 1']);
    expect(cached(store).profile.topics).toEqual(['Formula 1']);
    http.expectNone(URL);
  });

  it('AC3: an empty entry is rejected with a message; the next valid change clears it', () => {
    const { service, http } = setup();
    service.update({ blockedSources: ['   '] });
    expect(service.error()).toBe('Blocked sources must not contain an empty entry.');
    expect(service.profile().blockedSources).toEqual([]);
    http.expectNone(URL);

    service.update({ blockedSources: ['  Daily Rumour '] });
    expect(service.error()).toBeNull();
    expect(service.profile().blockedSources).toEqual(['Daily Rumour']);
    http.expectOne(URL).flush({});
  });

  it('adopts the proxy copy at start-up, normalised', async () => {
    const { service, http, store } = setup();
    const loading = service.load();
    http.expectOne({ method: 'GET', url: URL }).flush({ keywords: ['rust'], unknown: true });
    await loading;
    expect(service.profile()).toEqual({ ...DEFAULT_PROFILE, keywords: ['rust'] });
    expect(cached(store).synced).toBe(true);
  });

  it('re-sends a change that never reached the proxy instead of overwriting it', async () => {
    const first = setup();
    first.service.update({ topics: ['Space'] });
    first.http.expectOne(URL).error(new ProgressEvent('offline'));
    await Promise.resolve();
    expect(cached(first.store).synced).toBe(false);

    const second = setup(first.store);
    const loading = second.service.load();
    const req = second.http.expectOne({ method: 'PUT', url: URL });
    expect(req.request.body.topics).toEqual(['Space']);
    req.flush(req.request.body);
    await loading;
    second.http.verify();
    expect(cached(second.store).synced).toBe(true);
  });

  it('ignores a slow start-up reply that arrives after a newer local change', async () => {
    const { service, http } = setup();
    const loading = service.load();
    service.update({ topics: ['Local'] });
    http.expectOne({ method: 'GET', url: URL }).flush({ ...DEFAULT_PROFILE, topics: ['Remote'] });
    await loading;
    expect(service.profile().topics).toEqual(['Local']);
    http.expectOne({ method: 'PUT', url: URL }).flush({});
  });

  it('shows the proxy message when it refuses a change', async () => {
    const { service, http } = setup();
    service.update({ keywords: ['ai'] });
    http
      .expectOne(URL)
      .flush({ code: 'BAD_REQUEST', message: 'Nope.' }, { status: 400, statusText: 'Bad' });
    await Promise.resolve();
    expect(service.error()).toBe('Nope.');
  });

  it('falls back to defaults when storage was cleared or corrupted', () => {
    expect(setup().service.profile()).toEqual(DEFAULT_PROFILE);
    const store = new MemoryStore();
    store.write(PROFILE_STORAGE_KEY, '{oops');
    expect(setup(store).service.profile()).toEqual(DEFAULT_PROFILE);
  });
});
