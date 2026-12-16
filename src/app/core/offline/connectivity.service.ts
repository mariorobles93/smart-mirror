import { DestroyRef, Injectable, inject } from '@angular/core';
import { interval, type Subscription } from 'rxjs';
import { SignalState } from '../state/signal-state';
import { BrowserRuntime } from './browser-runtime';

/** How often the mirror re-checks the network while it is offline (F-02 AC3). */
export const OFFLINE_RETRY_MS = 60_000;

interface ConnectivityState {
  online: boolean;
  /** Re-checks made during the current offline spell. Reset when the network comes back. */
  retries: number;
  /** ISO 8601 time of the last re-check, or null if none in this offline spell. */
  lastRetryAt: string | null;
}

/**
 * Whether the mirror has a network. Starts from the browser's view at boot, follows online/offline
 * events (Wi-Fi that connects late), and while offline re-checks every 60 s in case an event was
 * missed. Data services can watch `online` to refresh when it turns true.
 */
@Injectable({ providedIn: 'root' })
export class ConnectivityService {
  readonly #runtime = inject(BrowserRuntime);
  readonly #store = new SignalState<ConnectivityState>({
    online: true,
    retries: 0,
    lastRetryAt: null,
  });
  #retry: Subscription | null = null;
  #stopEvents: (() => void) | null = null;

  readonly online = this.#store.select((s) => s.online);
  readonly retries = this.#store.select((s) => s.retries);
  readonly lastRetryAt = this.#store.select((s) => s.lastRetryAt);

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  /** Reads the current state and starts listening. Safe to call more than once. */
  start(): void {
    if (this.#stopEvents) return;
    this.#stopEvents = this.#runtime.onConnectivityChange((online) => this.#apply(online));
    this.#apply(this.#runtime.isOnline());
  }

  stop(): void {
    this.#stopEvents?.();
    this.#stopEvents = null;
    this.#stopRetrying();
  }

  /** Re-check now (also what the 60 s retry does). */
  check(): void {
    this.#apply(this.#runtime.isOnline());
  }

  #apply(online: boolean): void {
    if (online) {
      this.#stopRetrying();
      this.#store.set({ online: true, retries: 0, lastRetryAt: null });
      return;
    }
    this.#store.patch({ online: false });
    this.#retry ??= interval(OFFLINE_RETRY_MS).subscribe(() => {
      this.#store.update((s) => ({
        ...s,
        retries: s.retries + 1,
        lastRetryAt: this.#runtime.now().toISOString(),
      }));
      this.check();
    });
  }

  #stopRetrying(): void {
    this.#retry?.unsubscribe();
    this.#retry = null;
  }
}
