import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, type Route } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from './app.routes';
import { MirrorShell } from './layout/mirror-shell/mirror-shell';
import { CompanionPage } from './features/companion/companion-page';

function routeFor(path: string): Route {
  const route = routes.find((r) => r.path === path);
  if (!route) throw new Error(`No route for /${path}`);
  return route;
}

describe('app routes', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter(routes)] });
  });

  it.each(['mirror', 'companion'])('lazy-loads /%s instead of bundling it eagerly', (path) => {
    const route = routeFor(path);
    expect(route.loadComponent ?? route.loadChildren).toBeTypeOf('function');
    expect(route.component).toBeUndefined();
  });

  it('opens the empty mirror shell at /', async () => {
    const harness = await RouterTestingHarness.create();
    const shell = await harness.navigateByUrl('/', MirrorShell);
    expect(shell).toBeInstanceOf(MirrorShell);
    expect(harness.routeNativeElement?.querySelector('main[aria-label="Mirror"]')).not.toBeNull();
  });

  it('opens the companion at /companion', async () => {
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl('/companion', CompanionPage);
    expect(page).toBeInstanceOf(CompanionPage);
  });

  it('sends unknown paths to the mirror', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/nope', MirrorShell);
    expect(TestBed.inject(Router).url).toBe('/mirror');
  });
});
