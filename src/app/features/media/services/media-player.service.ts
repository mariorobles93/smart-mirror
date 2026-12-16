import {
  Injectable,
  InjectionToken,
  inject,
  makeEnvironmentProviders,
  provideEnvironmentInitializer,
  type EnvironmentProviders,
} from '@angular/core';
import type { MediaTrack } from '@contracts/models';
import type { MediaProvider, PlayerApi, ProviderEvent } from '@contracts/services';
import { SignalState } from '../../../core/state/signal-state';
import { AudioProvider } from './audio.provider';

export type PlayerStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'error';

export interface PlayerError {
  trackId: string;
  message: string;
}

/** Progress updates closer together than this (ms) are dropped unless the position jumped. */
export const PROGRESS_MIN_INTERVAL_MS = 250;
/** `previous()` restarts the current track when it has played longer than this (s). */
export const RESTART_THRESHOLD_SECONDS = 3;
export const MIN_RATE = 0.5;
export const MAX_RATE = 3;
/** Upcoming tracks beyond this many are dropped (P-04). */
export const MAX_QUEUE_LENGTH = 1000;

/** `off`: stop after the queue; `all`: played tracks go back to the end; `one`: loop the track. */
export type RepeatMode = 'off' | 'all' | 'one';

/** Random source for `shuffle()`, a number in [0, 1); tests replace it. */
export const QUEUE_RANDOM = new InjectionToken<() => number>('QUEUE_RANDOM', {
  providedIn: 'root',
  factory: () => Math.random,
});

/**
 * Optional, feature-local capability (not part of CT-2): a provider that cannot change its volume
 * (some iframe players) sets `volumeControl = false`, and the player then leaves it alone.
 */
export interface VolumeCapability {
  readonly volumeControl?: boolean;
}

function hasVolumeControl(p: MediaProvider | null): boolean {
  return p !== null && (p as MediaProvider & VolumeCapability).volumeControl !== false;
}

/** Speed only applies to podcasts; music and video always play at normal speed (P-03). */
function rateFor(track: MediaTrack | null, rate: number): number {
  return track?.type === 'podcast' ? rate : 1;
}

interface PlayerState {
  current: MediaTrack | null;
  queue: MediaTrack[];
  history: MediaTrack[];
  status: PlayerStatus;
  progress: number;
  duration: number;
  volume: number;
  rate: number;
  error: PlayerError | null;
  /** Whether the active provider can change its volume. */
  volumeControl: boolean;
  repeat: RepeatMode;
  /** Counts every start of a track, so watchers can tell a restart of the same track. */
  startId: number;
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/**
 * The one media player (P-01a). Sources plug in as `MediaProvider`s, chosen by `track.provider`,
 * so a new source never needs a change here. Only the active provider's events count. A newer
 * `play(track)` supersedes a load still in flight. On a provider error the player records it and
 * moves to the next queued track, or stops when the queue is empty.
 */
@Injectable({ providedIn: 'root' })
export class MediaPlayerService implements PlayerApi {
  readonly #store = new SignalState<PlayerState>({
    current: null,
    queue: [],
    history: [],
    status: 'idle',
    progress: 0,
    duration: 0,
    volume: 1,
    rate: 1,
    error: null,
    volumeControl: true,
    repeat: 'off',
    startId: 0,
  });
  readonly #random = inject(QUEUE_RANDOM);
  readonly #providers = new Map<MediaTrack['provider'], MediaProvider>();
  readonly #unsubscribe = new Map<MediaTrack['provider'], () => void>();
  #active: MediaProvider | null = null;
  /** Bumped by every start, pause-while-loading and stop: stale async results check it. */
  #token = 0;
  /** Whether the current track finished loading in its provider (so play() can just resume). */
  #loaded = false;
  #lastProgressAt = Number.NEGATIVE_INFINITY;

  readonly current = this.#store.select((s) => s.current);
  readonly queue = this.#store.select((s) => s.queue);
  readonly isPlaying = this.#store.select((s) => s.status === 'playing');
  readonly progress = this.#store.select((s) => s.progress);
  readonly duration = this.#store.select((s) => s.duration);
  readonly volume = this.#store.select((s) => s.volume);
  readonly rate = this.#store.select((s) => s.rate);
  readonly status = this.#store.select((s) => s.status);
  readonly error = this.#store.select((s) => s.error);
  /** A live stream (no known duration) cannot seek. */
  readonly seekable = this.#store.select((s) => s.current !== null && s.duration > 0);
  /** Speed can be changed for podcasts only. */
  readonly rateAdjustable = this.#store.select((s) => s.current?.type === 'podcast');
  readonly volumeControl = this.#store.select((s) => s.volumeControl);
  readonly repeat = this.#store.select((s) => s.repeat);
  /** Bumped each time a track starts loading (P-08 uses it to resume once per start). */
  readonly startId = this.#store.select((s) => s.startId);

  registerProvider(p: MediaProvider): void {
    this.#unsubscribe.get(p.id)?.();
    this.#providers.set(p.id, p);
    this.#unsubscribe.set(
      p.id,
      p.onEvent((e) => {
        if (p === this.#active) this.#onEvent(e);
      }),
    );
  }

  play(track?: MediaTrack): void {
    if (track) {
      void this.#start(track);
      return;
    }
    const { current, status } = this.#store.state();
    if (current && this.#loaded && status === 'paused' && this.#active) {
      const token = this.#token;
      this.#active.play().then(
        () => token === this.#token && this.#store.patch({ status: 'playing' }),
        (err: unknown) => token === this.#token && this.#fail(err),
      );
    } else if (current && (status === 'paused' || status === 'idle' || status === 'error')) {
      void this.#start(current, { keepHistory: true });
    } else if (!current && this.queue().length > 0) {
      this.next();
    }
  }

  pause(): void {
    const { status } = this.#store.state();
    if (status === 'loading') {
      this.#token++; // the load finishes but does not start playing
      this.#loaded = false;
    }
    if (status === 'loading' || status === 'playing') {
      this.#active?.pause();
      this.#store.patch({ status: 'paused' });
    }
  }

  next(): void {
    const { queue, current, repeat } = this.#store.state();
    const [head, ...rest] = queue;
    if (!head) return;
    // With repeat all, the track we leave goes to the end so the queue cycles.
    const recycled = repeat === 'all' && current ? [...rest, current] : rest;
    this.#store.patch({ queue: recycled.slice(0, MAX_QUEUE_LENGTH) });
    void this.#start(head);
  }

  previous(): void {
    const { history, current, progress } = this.#store.state();
    const prev = history.at(-1);
    if (!prev || progress > RESTART_THRESHOLD_SECONDS) {
      this.seek(0);
      return;
    }
    this.#store.update((s) => ({
      ...s,
      history: s.history.slice(0, -1),
      queue: current ? [current, ...s.queue] : s.queue,
    }));
    void this.#start(prev, { keepHistory: true });
  }

  /** Jumps to `s` seconds, clamped to the track. Ignored for live streams (no known duration). */
  seek(s: number): void {
    const { duration } = this.#store.state();
    if (!this.seekable() || !Number.isFinite(s)) return;
    const target = clamp(s, 0, duration);
    this.#active?.seek(target);
    this.#lastProgressAt = Number.NEGATIVE_INFINITY;
    this.#store.patch({ progress: target });
  }

  setVolume(v: number): void {
    if (!Number.isFinite(v)) return;
    const volume = clamp(v, 0, 1);
    this.#store.patch({ volume });
    this.#applyVolume(this.#active, volume);
  }

  setRate(r: number): void {
    if (!Number.isFinite(r)) return;
    const rate = clamp(r, MIN_RATE, MAX_RATE);
    this.#store.patch({ rate });
    this.#active?.setRate?.(rateFor(this.current(), rate));
  }

  /**
   * Adds a track to the end, or right after the current track with `playNext`. Duplicates are
   * allowed. Returns false (and changes nothing) when the queue already holds `MAX_QUEUE_LENGTH`.
   */
  enqueue(t: MediaTrack, opts?: { playNext?: boolean }): boolean {
    if (this.queue().length >= MAX_QUEUE_LENGTH) return false;
    this.#store.update((s) => ({
      ...s,
      queue: opts?.playNext ? [t, ...s.queue] : [...s.queue, t],
    }));
    return true;
  }

  /**
   * Removes every queued copy of the track. Removing the track that is playing skips to the next
   * one, or stops when nothing follows.
   */
  removeFromQueue(id: string): void {
    this.#store.update((s) => ({ ...s, queue: s.queue.filter((t) => t.id !== id) }));
    if (this.current()?.id === id) this.#skipCurrent();
  }

  /** Removes the one queued entry at `index` (so one of several duplicates can go). */
  removeAt(index: number): boolean {
    if (!this.#validIndex(index)) return false;
    this.#store.update((s) => ({ ...s, queue: s.queue.filter((_, i) => i !== index) }));
    return true;
  }

  /** Moves the queued entry at `from` to `to` (the other entries shift). */
  move(from: number, to: number): boolean {
    if (!this.#validIndex(from) || !this.#validIndex(to)) return false;
    this.#store.update((s) => {
      const queue = [...s.queue];
      const [moved] = queue.splice(from, 1);
      queue.splice(to, 0, moved);
      return { ...s, queue };
    });
    return true;
  }

  /** Shuffles the upcoming tracks once (Fisher-Yates); the current track keeps playing. */
  shuffle(): void {
    this.#store.update((s) => {
      const queue = [...s.queue];
      for (let i = queue.length - 1; i > 0; i--) {
        const j = Math.floor(this.#random() * (i + 1));
        [queue[i], queue[j]] = [queue[j], queue[i]];
      }
      return { ...s, queue };
    });
  }

  setRepeat(mode: RepeatMode): void {
    this.#store.patch({ repeat: mode });
  }

  /** Empties the upcoming queue and turns repeat off: the current track finishes, nothing follows. */
  clearQueue(): void {
    this.#store.patch({ queue: [], repeat: 'off' });
  }

  /**
   * Puts back a saved current track and queue (P-08) without playing them: `play()` then starts
   * the current track. Ignored once anything is playing or queued, so it never overwrites a session.
   */
  restore(current: MediaTrack | null, queue: readonly MediaTrack[]): boolean {
    const s = this.#store.state();
    if (s.current || s.queue.length > 0 || s.status !== 'idle') return false;
    this.#store.patch({
      current,
      queue: queue.slice(0, MAX_QUEUE_LENGTH),
      progress: 0,
      duration: current?.durationSec ?? 0,
    });
    return true;
  }

  /** Stops playback and forgets the current track; the queue stays. */
  stop(): void {
    this.#token++;
    this.#active?.pause();
    this.#loaded = false;
    this.#store.patch({ current: null, status: 'idle', progress: 0, duration: 0 });
  }

  #validIndex(i: number): boolean {
    return Number.isInteger(i) && i >= 0 && i < this.queue().length;
  }

  /** Leaves the current track without recycling it (it was removed). */
  #skipCurrent(): void {
    const [head, ...rest] = this.queue();
    if (!head) {
      this.stop();
      return;
    }
    this.#store.patch({ queue: rest });
    void this.#start(head);
  }

  async #start(track: MediaTrack, opts: { keepHistory?: boolean } = {}): Promise<void> {
    const token = ++this.#token;
    const provider = this.#providers.get(track.provider);
    const previous = this.#store.state().current;
    this.#active?.pause();
    this.#active = provider ?? null;
    this.#loaded = false;
    this.#lastProgressAt = Number.NEGATIVE_INFINITY;
    this.#store.update((s) => ({
      ...s,
      current: track,
      history:
        !opts.keepHistory && previous && previous.id !== track.id
          ? [...s.history, previous].slice(-50)
          : s.history,
      status: 'loading',
      startId: s.startId + 1,
      progress: 0,
      duration: track.durationSec ?? 0,
      error: null,
      volumeControl: hasVolumeControl(provider ?? null),
    }));
    if (!provider) {
      this.#fail(new Error(`No player for ${track.provider} is available.`));
      return;
    }
    try {
      await provider.load(track);
      if (token !== this.#token) return;
      this.#loaded = true;
      this.#applyVolume(provider, this.volume());
      provider.setRate?.(rateFor(track, this.rate()));
      await provider.play();
      if (token !== this.#token) return;
      this.#store.patch({ status: 'playing' });
    } catch (err) {
      if (token === this.#token) this.#fail(err);
    }
  }

  #applyVolume(provider: MediaProvider | null, volume: number): void {
    if (!provider || !hasVolumeControl(provider)) return;
    try {
      provider.setVolume(volume);
    } catch {
      this.#store.patch({ volumeControl: false }); // the provider refused: treat as no control
    }
  }

  #onEvent(e: ProviderEvent): void {
    const { status, progress } = this.#store.state();
    switch (e.kind) {
      case 'progress': {
        const now = Date.now();
        const jumped = Math.abs(e.seconds - progress) > 1;
        if (!jumped && now - this.#lastProgressAt < PROGRESS_MIN_INTERVAL_MS) return;
        this.#lastProgressAt = now;
        this.#store.patch({
          progress: e.seconds,
          ...(e.duration > 0 ? { duration: e.duration } : {}),
        });
        return;
      }
      case 'state':
        // Providers emit pause while switching source; only the load result decides then.
        if (status === 'loading') return;
        if (e.playing) this.#store.patch({ status: 'playing' });
        else if (status === 'playing') this.#store.patch({ status: 'paused' });
        return;
      case 'ended': {
        const current = this.current();
        if (this.repeat() === 'one' && current) void this.#start(current, { keepHistory: true });
        else this.#advanceOrStop('idle');
        return;
      }
      case 'error':
        this.#fail(new Error(e.message));
        return;
    }
  }

  #fail(err: unknown): void {
    const current = this.#store.state().current;
    const message = err instanceof Error ? err.message : String(err);
    this.#store.patch({ error: current ? { trackId: current.id, message } : null });
    this.#advanceOrStop('error');
  }

  /** Plays the next queued track, or stops with the given status when the queue is empty. */
  #advanceOrStop(status: 'idle' | 'error'): void {
    const { queue, repeat, current } = this.#store.state();
    // Repeat all with a single track: it loops on its own.
    if (queue.length === 0 && repeat === 'all' && current && status === 'idle') {
      void this.#start(current, { keepHistory: true });
      return;
    }
    if (queue.length > 0) {
      const error = this.error();
      this.next();
      // Keep the skipped track's error visible unless the next track already failed too.
      if (error && !this.error()) this.#store.patch({ error });
      return;
    }
    this.#token++;
    this.#active?.pause();
    this.#loaded = false;
    this.#store.patch({ status });
  }
}

/** Creates the player and registers the built-in audio provider (P-01a). */
export function provideMediaPlayer(): EnvironmentProviders {
  return makeEnvironmentProviders([
    provideEnvironmentInitializer(() => {
      inject(MediaPlayerService).registerProvider(inject(AudioProvider));
    }),
  ]);
}
