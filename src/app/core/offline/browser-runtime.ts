import { DOCUMENT, Injectable, inject } from '@angular/core';

/**
 * The browser APIs that kiosk recovery and connectivity use, behind one injectable so tests can
 * replace it. Nothing else in core/offline touches `window`, `navigator` or `location` directly.
 */
@Injectable({ providedIn: 'root' })
export class BrowserRuntime {
  readonly #window = inject(DOCUMENT).defaultView;

  /** The browser's own view of the network. `true` when there is no window (server, tests). */
  isOnline(): boolean {
    return this.#window?.navigator.onLine ?? true;
  }

  /** Calls `cb` with the new state on every `online` / `offline` event. Returns an unsubscribe. */
  onConnectivityChange(cb: (online: boolean) => void): () => void {
    const win = this.#window;
    if (!win) return () => undefined;
    const online = () => cb(true);
    const offline = () => cb(false);
    win.addEventListener('online', online);
    win.addEventListener('offline', offline);
    return () => {
      win.removeEventListener('online', online);
      win.removeEventListener('offline', offline);
    };
  }

  reload(): void {
    this.#window?.location.reload();
  }

  now(): Date {
    return new Date();
  }

  /** Session storage that survives a reload of the tab. Missing or blocked storage reads as empty. */
  readSession(key: string): string | null {
    try {
      return this.#window?.sessionStorage.getItem(key) ?? null;
    } catch {
      return null;
    }
  }

  writeSession(key: string, value: string): void {
    try {
      this.#window?.sessionStorage.setItem(key, value);
    } catch {
      // Storage full or blocked: recovery still works, only the reload back-off is lost.
    }
  }
}
