import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { App } from './app';
import { APP_ENVIRONMENT } from './core/config/app-environment';

describe('App', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [App], providers: [provideRouter([])] });
  });

  it('creates the root component with a router outlet', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).querySelector('router-outlet')).not.toBeNull();
  });

  it('provides non-secret build settings only', () => {
    const env = TestBed.inject(APP_ENVIRONMENT);
    expect(Object.keys(env).sort()).toEqual(['apiBase', 'production']);
    expect(env.apiBase).toBe('/api');
  });
});
