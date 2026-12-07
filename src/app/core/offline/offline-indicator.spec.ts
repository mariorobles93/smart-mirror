import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { BrowserRuntime } from './browser-runtime';
import { ConnectivityService } from './connectivity.service';
import { OfflineIndicator } from './offline-indicator';
import { FakeBrowserRuntime } from './testing';

describe('OfflineIndicator (F-02 AC3)', () => {
  let runtime: FakeBrowserRuntime;
  let fixture: ComponentFixture<OfflineIndicator>;

  beforeEach(() => {
    runtime = new FakeBrowserRuntime();
    TestBed.configureTestingModule({ providers: [{ provide: BrowserRuntime, useValue: runtime }] });
  });

  async function render(): Promise<HTMLElement> {
    TestBed.inject(ConnectivityService).start();
    fixture = TestBed.createComponent(OfflineIndicator);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  const note = (el: HTMLElement) => el.querySelector('[data-testid="offline-indicator"]');

  it('shows an offline note when there is no network at boot', async () => {
    runtime.online = false;
    const el = await render();
    expect(note(el)?.textContent).toContain('Offline');
    expect(note(el)?.getAttribute('role')).toBe('status');
  });

  it('shows nothing while online, and follows the network as it drops and returns', async () => {
    const el = await render();
    expect(note(el)).toBeNull();

    runtime.setOnline(false);
    await fixture.whenStable();
    expect(note(el)).not.toBeNull();

    runtime.setOnline(true);
    await fixture.whenStable();
    expect(note(el)).toBeNull();
  });
});
