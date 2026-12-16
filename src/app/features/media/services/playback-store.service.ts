import { InjectionToken, Injectable, effect, inject, untracked } from '@angular/core';
import type { MediaTrack } from '@contracts/models';
import { LocalStore } from '../../../core/storage/local-store';
import { MediaPlayerService } from './media-player.service';
import { toTrack } from './queue-commands.service';

export const POSITIONS_KEY = 'mirror.playback.positions';
export const QUEUE_KEY = 'mirror.playback.queue';
/** While playing, the position is written at most this often (ms). */
export const SAVE_INTERVAL_MS = 10_000;
/** Played beyond this share of the episode counts as finished. */
export const FINISHED_RATIO = 0.95;
/** Resume this many seconds before the saved position, to pick up the thread. */
export const RESUME_REWIND_SECONDS = 2;
/** Positions under this (s) are not worth saving. */
export const MIN_SAVED_SECONDS = 5;
/** Most saved positions / finished ids kept; the oldest go first. */
export const MAX_SAVED = 200;

/** Wall-clock time in epoch ms, for save timing and pruning; tests replace it. */
export const PLAYBACK_NOW = new InjectionToken<() => number>('PLAYBACK_NOW', {
  providedIn: 'root',
  factory: () => Date.now,
});

export interface SavedPosition {
  seconds: number;
  duration: number;
  /** Epoch ms of the last save, for pruning. */
  at: number;
}

interface PositionsFile {
  v: 1;
  positions: Record<string, SavedPosition>;
  /** Finished episode ids, oldest first. */
  finished: string[];
}

interface QueueFile {
  v: 1;
  current: MediaTrack | null;
  queue: MediaTrack[];
}

/** Only podcasts resume; music and video start from the top (decision 0023). */
const resumable = (t: MediaTrack | null): t is MediaTrack => t?.type === 'podcast';

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

function parse(raw: string | null): unknown {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

function readPositions(raw: string | null): PositionsFile {
  const data = parse(raw);
  const empty: PositionsFile = { v: 1, positions: {}, finished: [] };
  if (!isRecord(data) || !isRecord(data['positions'])) return empty;
  const positions: Record<string, SavedPosition> = {};
  for (const [id, p] of Object.entries(data['positions'])) {
    if (!isRecord(p)) continue;
    const { seconds, duration, at } = p;
    if (typeof seconds === 'number' && typeof duration === 'number' && typeof at === 'number') {
      if (Number.isFinite(seconds) && seconds >= 0) positions[id] = { seconds, duration, at };
    }
  }
  const finished = Array.isArray(data['finished'])
    ? data['finished'].filter((id): id is string => typeof id === 'string')
    : [];
  return { v: 1, positions, finished };
}

function readQueue(raw: string | null): QueueFile | null {
  const data = parse(raw);
  if (!isRecord(data) || !Array.isArray(data['queue'])) return null;
  return {
    v: 1,
    current: toTrack(data['current']),
    queue: data['queue'].map(toTrack).filter((t): t is MediaTrack => t !== null),
  };
}

/**
 * Remembers where each podcast was left and keeps the queue across restarts (P-08). Positions
 * are written when playback pauses, stops or changes track, and every 10 s while playing; past
 * 95% an episode is marked finished and starts from the top next time. On start the saved
 * queue and current track are put back without playing.
 */
@Injectable({ providedIn: 'root' })
export class PlaybackStore {
  readonly #player = inject(MediaPlayerService);
  readonly #storage = inject(LocalStore);
  readonly #now = inject(PLAYBACK_NOW);
  #file = readPositions(this.#storage.read(POSITIONS_KEY));

  /** The track being followed and its last known position. */
  #last: { track: MediaTrack; seconds: number; duration: number } | null = null;
  #lastWrite = 0;
  /** A start of this track id is waiting for its resume seek. */
  #pendingResume: string | null = null;
  /** The player's `startId` last seen. */
  #seenStart = 0;

  constructor() {
    const saved = readQueue(this.#storage.read(QUEUE_KEY));
    if (saved) this.#player.restore(saved.current, saved.queue);

    effect(() => this.#follow());
    effect(() => {
      const file: QueueFile = {
        v: 1,
        current: this.#player.current(),
        queue: this.#player.queue(),
      };
      untracked(() => this.#storage.write(QUEUE_KEY, JSON.stringify(file)));
    });
  }

  /** The saved position of a track, if any. */
  position(trackId: string): SavedPosition | null {
    return this.#file.positions[trackId] ?? null;
  }

  isFinished(trackId: string): boolean {
    return this.#file.finished.includes(trackId);
  }

  /** Forgets a track (for example an episode removed from its feed). */
  forget(trackId: string): void {
    delete this.#file.positions[trackId];
    this.#file.finished = this.#file.finished.filter((id) => id !== trackId);
    this.#persist();
  }

  /** Writes the current track's position now (also called on pause, stop and track change). */
  flush(): void {
    const last = this.#last;
    if (!last || !resumable(last.track)) return;
    this.#save(last.track.id, last.seconds, last.duration);
  }

  /**
   * One effect, so the order is fixed: notice a new start (save how far the previous run got,
   * then wait to resume), resume once the track plays with a known duration, then record and
   * save the position.
   */
  #follow(): void {
    const current = this.#player.current();
    const status = this.#player.status();
    const seconds = this.#player.progress();
    const duration = this.#player.duration();
    const startId = this.#player.startId();
    untracked(() => {
      if (this.#last && this.#last.track.id !== current?.id) {
        this.flush(); // left the track: save where it was
        this.#last = null;
      }
      if (!current) return;

      if (startId !== this.#seenStart) {
        this.#seenStart = startId;
        // A restart of the same track (repeat one, play after an error) saves how far it got.
        if (this.#last?.track.id === current.id && this.#last.seconds > 0) this.flush();
        this.#last = { track: current, seconds: 0, duration };
        this.#pendingResume = resumable(current) ? current.id : null;
      }

      if (this.#pendingResume === current.id) {
        // Progress reads 0 until the seek lands; that is not where the listener is.
        if (status !== 'playing' || duration <= 0) return;
        this.#pendingResume = null;
        if (this.#resume(current.id, duration)) return; // the seek re-runs this effect
      }
      if (status === 'loading') return;

      this.#last = { track: current, seconds, duration };
      const now = this.#now();
      if (status !== 'playing' || now - this.#lastWrite >= SAVE_INTERVAL_MS) {
        this.#lastWrite = now;
        this.flush();
      }
    });
  }

  /** Seeks to the saved position; returns whether it did. */
  #resume(id: string, duration: number): boolean {
    const saved = this.position(id);
    if (!saved) return false;
    // The episode may have been re-cut: a position past its end, or near it, starts over.
    if (saved.seconds >= duration * FINISHED_RATIO) {
      this.forget(id);
      return false;
    }
    this.#player.seek(Math.max(0, saved.seconds - RESUME_REWIND_SECONDS));
    return true;
  }

  #save(id: string, seconds: number, duration: number): void {
    if (duration > 0 && seconds >= duration * FINISHED_RATIO) {
      delete this.#file.positions[id];
      this.#file.finished = [...this.#file.finished.filter((f) => f !== id), id].slice(-MAX_SAVED);
    } else if (seconds < MIN_SAVED_SECONDS) {
      return; // barely started: keep any earlier position rather than overwrite it with 0
    } else {
      this.#file.positions[id] = { seconds, duration, at: this.#now() };
      this.#file.finished = this.#file.finished.filter((f) => f !== id);
      this.#prune();
    }
    this.#persist();
  }

  #prune(): void {
    const entries = Object.entries(this.#file.positions);
    if (entries.length <= MAX_SAVED) return;
    entries.sort(([, a], [, b]) => b.at - a.at);
    this.#file.positions = Object.fromEntries(entries.slice(0, MAX_SAVED));
  }

  #persist(): void {
    this.#storage.write(POSITIONS_KEY, JSON.stringify(this.#file));
  }
}
