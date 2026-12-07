import { Injectable, inject } from '@angular/core';
import type { MediaTrack } from '@contracts/models';
import type { CommandResult } from '@contracts/remote';
import { registerCommand, type CommandArgs } from '../../../core/commands';
import { MediaPlayerService, type RepeatMode } from './media-player.service';

export const SPOKEN_BAD_TRACK = "Sorry, I couldn't find that to add.";
export const SPOKEN_QUEUE_FULL = 'The queue is full.';
export const SPOKEN_NOT_IN_QUEUE = "That isn't in the queue.";
export const SPOKEN_CONFIRM_REMOVE = "That's playing now. Say it again to remove it.";
export const SPOKEN_QUEUE_CLEARED = 'Queue cleared. This track will finish.';

const MEDIA_TYPES: readonly MediaTrack['type'][] = ['music', 'podcast', 'video'];
const PROVIDERS: readonly MediaTrack['provider'][] = ['audio', 'youtube', 'spotify'];

const ok = (message?: string, spoken?: string): CommandResult => ({
  ok: true,
  ...(message ? { message } : {}),
  ...(spoken ? { spoken } : {}),
});
const refuse = (message: string, spoken: string): CommandResult => ({ ok: false, message, spoken });

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const nonEmpty = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';
const optionalString = (v: unknown) => v === undefined || typeof v === 'string';

/** A `MediaTrack` (CT-1) from a command arg, or null when the shape is wrong. */
export function toTrack(v: unknown): MediaTrack | null {
  if (!isRecord(v)) return null;
  const { id, type, provider, title, uri, artist, artworkUrl, durationSec } = v;
  if (!nonEmpty(id) || !nonEmpty(title) || !nonEmpty(uri)) return null;
  if (!MEDIA_TYPES.includes(type as MediaTrack['type'])) return null;
  if (!PROVIDERS.includes(provider as MediaTrack['provider'])) return null;
  if (!optionalString(artist) || !optionalString(artworkUrl)) return null;
  if (durationSec !== undefined && (typeof durationSec !== 'number' || !(durationSec >= 0))) {
    return null;
  }
  return {
    id,
    type: type as MediaTrack['type'],
    provider: provider as MediaTrack['provider'],
    title,
    uri,
    ...(artist !== undefined ? { artist } : {}),
    ...(artworkUrl !== undefined ? { artworkUrl } : {}),
    ...(durationSec !== undefined ? { durationSec } : {}),
  };
}

/** A non-negative integer from a command arg; voice slots arrive as strings. */
function index(v: unknown): number | undefined {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  return typeof n === 'number' && Number.isInteger(n) && n >= 0 ? n : undefined;
}

const isTrue = (v: unknown) => v === true || v === 'true';

/**
 * Queue management (P-04): registers `media.enqueue`, `queue.remove` and `queue.clear` (CT-4).
 * Reorder, shuffle and repeat have no CT-4 command, so the UI calls them here directly.
 */
@Injectable({ providedIn: 'root' })
export class QueueCommandsService {
  readonly #player = inject(MediaPlayerService);

  constructor() {
    registerCommand('media.enqueue', (args) => Promise.resolve(this.enqueue(args)));
    registerCommand('queue.remove', (args) => Promise.resolve(this.remove(args)));
    registerCommand('queue.clear', () => Promise.resolve(this.clear()));
  }

  /** `{ track, playNext? }`: adds to the end, or right after the current track. */
  enqueue(args: CommandArgs): CommandResult {
    const track = toTrack(args['track']);
    if (!track) return refuse('bad-args', SPOKEN_BAD_TRACK);
    if (!this.#player.enqueue(track, { playNext: isTrue(args['playNext']) })) {
      return refuse('queue-full', SPOKEN_QUEUE_FULL);
    }
    return ok();
  }

  /**
   * `{ index }` removes one queued entry; `{ id }` removes every queued copy of a track. Removing
   * the track that is playing needs `confirm: true`, then the next track starts.
   */
  remove(args: CommandArgs): CommandResult {
    const at = index(args['index']);
    if (at !== undefined) {
      return this.#player.removeAt(at) ? ok() : refuse('not-in-queue', SPOKEN_NOT_IN_QUEUE);
    }
    const id = args['id'];
    if (!nonEmpty(id)) return refuse('bad-args', SPOKEN_NOT_IN_QUEUE);
    const playing = this.#player.current()?.id === id;
    if (!playing && !this.#player.queue().some((t) => t.id === id)) {
      return refuse('not-in-queue', SPOKEN_NOT_IN_QUEUE);
    }
    if (playing && !isTrue(args['confirm'])) {
      return refuse('confirm-required', SPOKEN_CONFIRM_REMOVE);
    }
    this.#player.removeFromQueue(id);
    return ok();
  }

  /** Empties the upcoming queue and turns repeat off; the current track finishes. */
  clear(): CommandResult {
    this.#player.clearQueue();
    return ok(undefined, SPOKEN_QUEUE_CLEARED);
  }

  move(from: number, to: number): boolean {
    return this.#player.move(from, to);
  }

  shuffle(): void {
    this.#player.shuffle();
  }

  setRepeat(mode: RepeatMode): void {
    this.#player.setRepeat(mode);
  }
}
