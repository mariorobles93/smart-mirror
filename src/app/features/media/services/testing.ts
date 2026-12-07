import type { MediaTrack } from '@contracts/models';
import type { MediaProvider, ProviderEvent } from '@contracts/services';
import type { AudioElementLike } from './audio-element';

/** Test track helper. */
export function track(id: string, extra: Partial<MediaTrack> = {}): MediaTrack {
  return {
    id,
    type: 'podcast',
    provider: 'audio',
    title: `Track ${id}`,
    uri: `https://media.example.test/${id}.mp3`,
    durationSec: 600,
    ...extra,
  };
}

/**
 * A scriptable `MediaProvider`. Loads resolve at once unless `holdLoads` is set (then call
 * `resolveLoad` / `rejectLoad`), or fail for track ids in `failIds`.
 */
export class FakeMediaProvider implements MediaProvider {
  readonly calls: string[] = [];
  readonly failIds = new Set<string>();
  holdLoads = false;
  volume = 1;
  rate = 1;
  position = 0;
  readonly #listeners = new Set<(e: ProviderEvent) => void>();
  readonly #pending: { id: string; resolve: () => void; reject: (e: Error) => void }[] = [];

  constructor(readonly id: MediaTrack['provider'] = 'audio') {}

  load(t: MediaTrack): Promise<void> {
    this.calls.push(`load:${t.id}`);
    if (this.failIds.has(t.id)) return Promise.reject(new Error(`cannot load ${t.id}`));
    if (!this.holdLoads) return Promise.resolve();
    return new Promise((resolve, reject) => this.#pending.push({ id: t.id, resolve, reject }));
  }

  resolveLoad(id: string): void {
    this.#take(id).resolve();
  }

  rejectLoad(id: string, message = 'load failed'): void {
    this.#take(id).reject(new Error(message));
  }

  play(): Promise<void> {
    this.calls.push('play');
    return Promise.resolve();
  }

  pause(): void {
    this.calls.push('pause');
  }

  seek(seconds: number): void {
    this.calls.push(`seek:${seconds}`);
    this.position = seconds;
  }

  setVolume(v: number): void {
    this.volume = v;
  }

  setRate(r: number): void {
    this.rate = r;
  }

  onEvent(cb: (e: ProviderEvent) => void): () => void {
    this.#listeners.add(cb);
    return () => this.#listeners.delete(cb);
  }

  emit(e: ProviderEvent): void {
    for (const cb of this.#listeners) cb(e);
  }

  #take(id: string) {
    const i = this.#pending.findIndex((p) => p.id === id);
    if (i < 0) throw new Error(`no pending load for ${id}`);
    return this.#pending.splice(i, 1)[0];
  }
}

/** A fake `<audio>` element: an EventTarget with the fields the audio provider touches. */
export class FakeAudioElement extends EventTarget implements AudioElementLike {
  src = '';
  preload: '' | 'none' | 'metadata' | 'auto' = '';
  currentTime = 0;
  duration = Number.NaN;
  volume = 1;
  playbackRate = 1;
  error: MediaError | null = null;
  playCalls = 0;
  pauseCalls = 0;
  playResult: Promise<void> = Promise.resolve();

  play(): Promise<void> {
    this.playCalls++;
    return this.playResult;
  }

  pause(): void {
    this.pauseCalls++;
  }

  load(): void {
    // Real elements reset and start fetching; tests dispatch canplay / error themselves.
  }

  fire(type: string): void {
    this.dispatchEvent(new Event(type));
  }

  fail(code: number): void {
    this.error = { code } as MediaError;
    this.fire('error');
  }
}
