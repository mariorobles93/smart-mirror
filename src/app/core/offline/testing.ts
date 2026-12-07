import { BrowserRuntime } from './browser-runtime';

/** Test double for BrowserRuntime: a controllable network, clock and session storage. */
export class FakeBrowserRuntime implements Pick<BrowserRuntime, keyof BrowserRuntime> {
  online = true;
  reloads = 0;
  readonly session = new Map<string, string>();
  #listeners = new Set<(online: boolean) => void>();

  isOnline(): boolean {
    return this.online;
  }

  onConnectivityChange(cb: (online: boolean) => void): () => void {
    this.#listeners.add(cb);
    return () => this.#listeners.delete(cb);
  }

  /** Changes the network and fires the matching browser event. */
  setOnline(online: boolean): void {
    this.online = online;
    for (const cb of this.#listeners) cb(online);
  }

  get listenerCount(): number {
    return this.#listeners.size;
  }

  reload(): void {
    this.reloads++;
  }

  now(): Date {
    return new Date();
  }

  readSession(key: string): string | null {
    return this.session.get(key) ?? null;
  }

  writeSession(key: string, value: string): void {
    this.session.set(key, value);
  }
}
