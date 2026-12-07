import { Injectable, inject } from '@angular/core';
import type { MediaTrack } from '@contracts/models';
import type { MediaProvider, ProviderEvent } from '@contracts/services';
import { AudioElementFactory, type AudioElementLike } from './audio-element';

/** At most one progress event per this many ms (the element can fire `timeupdate` very often). */
export const PROGRESS_THROTTLE_MS = 250;
/** A load that neither plays nor fails within this time counts as failed. */
export const LOAD_TIMEOUT_MS = 15_000;
/** `ended` this far (s) before the known duration is an unexpected end of stream. */
const EARLY_END_SECONDS = 2;

/**
 * HTML5 audio provider for podcasts and plain audio URLs (P-01a). One `<audio>` element, reused
 * for every track.
 */
@Injectable({ providedIn: 'root' })
export class AudioProvider implements MediaProvider {
  readonly id = 'audio' as const;
  readonly #factory = inject(AudioElementFactory);
  #element: AudioElementLike | null = null;
  readonly #listeners = new Set<(e: ProviderEvent) => void>();
  #lastProgressAt = Number.NEGATIVE_INFINITY;
  #expectedDuration = 0;
  #cancelLoad: (() => void) | null = null;

  async load(track: MediaTrack): Promise<void> {
    this.#cancelLoad?.();
    const el = this.#audio();
    this.#expectedDuration = track.durationSec ?? 0;
    this.#lastProgressAt = Number.NEGATIVE_INFINITY;
    el.preload = 'auto';
    el.src = track.uri;
    el.load();
    await new Promise<void>((resolve, reject) => {
      const done = (fn: () => void) => {
        clearTimeout(timer);
        el.removeEventListener('canplay', onReady);
        el.removeEventListener('error', onError);
        this.#cancelLoad = null;
        fn();
      };
      const onReady = () => done(resolve);
      const onError = () => done(() => reject(new Error(describeError(el))));
      const timer = setTimeout(
        () => done(() => reject(new Error(`Timed out loading "${track.title}".`))),
        LOAD_TIMEOUT_MS,
      );
      this.#cancelLoad = () => done(() => reject(new Error('Load superseded.')));
      el.addEventListener('canplay', onReady);
      el.addEventListener('error', onError);
    });
  }

  async play(): Promise<void> {
    await this.#audio().play();
  }

  pause(): void {
    this.#element?.pause();
  }

  seek(seconds: number): void {
    const el = this.#audio();
    el.currentTime = Math.max(0, seconds);
    this.#lastProgressAt = Number.NEGATIVE_INFINITY; // report the new position at once
  }

  setVolume(v: number): void {
    this.#audio().volume = Math.min(1, Math.max(0, v));
  }

  setRate(r: number): void {
    this.#audio().playbackRate = r;
  }

  onEvent(cb: (e: ProviderEvent) => void): () => void {
    this.#listeners.add(cb);
    return () => this.#listeners.delete(cb);
  }

  #emit(event: ProviderEvent): void {
    for (const cb of this.#listeners) cb(event);
  }

  #audio(): AudioElementLike {
    if (this.#element) return this.#element;
    const el = this.#factory.create();
    el.addEventListener('timeupdate', () => {
      const now = Date.now();
      if (now - this.#lastProgressAt < PROGRESS_THROTTLE_MS) return;
      this.#lastProgressAt = now;
      this.#emit({ kind: 'progress', seconds: el.currentTime, duration: this.#duration(el) });
    });
    el.addEventListener('playing', () => this.#emit({ kind: 'state', playing: true }));
    el.addEventListener('pause', () => this.#emit({ kind: 'state', playing: false }));
    el.addEventListener('ended', () => {
      const duration = this.#duration(el);
      if (duration > 0 && el.currentTime < duration - EARLY_END_SECONDS) {
        this.#emit({ kind: 'error', message: 'The stream ended unexpectedly.' });
      } else {
        this.#emit({ kind: 'ended' });
      }
    });
    el.addEventListener('error', () => {
      // Load failures are reported by load(); this covers errors during playback.
      if (!this.#cancelLoad) this.#emit({ kind: 'error', message: describeError(el) });
    });
    this.#element = el;
    return el;
  }

  #duration(el: AudioElementLike): number {
    return Number.isFinite(el.duration) && el.duration > 0 ? el.duration : this.#expectedDuration;
  }
}

function describeError(el: AudioElementLike): string {
  const code = el.error?.code;
  switch (code) {
    case 1:
      return 'Playback was aborted.';
    case 2:
      return 'A network error stopped the audio.';
    case 3:
      return 'The audio could not be decoded.';
    case 4:
      return 'This audio format or address is not supported.';
    default:
      return 'The audio could not be played.';
  }
}
