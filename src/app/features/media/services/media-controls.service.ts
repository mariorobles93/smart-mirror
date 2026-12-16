import {
  DOCUMENT,
  DestroyRef,
  Injectable,
  inject,
  makeEnvironmentProviders,
  provideEnvironmentInitializer,
  type EnvironmentProviders,
} from '@angular/core';
import type { CommandName, CommandResult } from '@contracts/remote';
import { CommandRegistryService, registerCommand, type CommandArgs } from '../../../core/commands';
import { MediaPlayerService, provideMediaPlayer } from './media-player.service';
import { MediaSessionPort, type MediaKeyAction } from './media-session';
import { PlaybackStore } from './playback-store.service';
import { QueueCommandsService } from './queue-commands.service';

export const SPOKEN_NOTHING_TO_PLAY = "There's nothing to play.";
export const SPOKEN_END_OF_QUEUE = "That's the end of the queue.";
export const SPOKEN_NOT_SEEKABLE = "You can't skip around in a live stream.";
export const SPOKEN_NO_VOLUME = "This player's volume can't be changed here.";
export const SPOKEN_NO_RATE = 'Speed can only be changed for podcasts.';
export const SPOKEN_BAD_ARGS = "Sorry, I didn't catch the amount.";

/** Arrow keys jump this far (s). */
export const SEEK_STEP_SECONDS = 10;
/** Arrow keys change the volume by this much (0 to 1 scale). */
export const VOLUME_STEP = 0.1;
/** `<` and `>` change the podcast speed by this much. */
export const RATE_STEP = 0.25;

/** What a key does: toggle play/pause, run a command (with args), or nudge the podcast speed. */
export type KeyBinding =
  'toggle' | CommandName | { cmd: CommandName; args: CommandArgs } | { rateDelta: number };

/** Keyboard keys (`KeyboardEvent.key`) and what each one does. Space toggles play/pause. */
export const MEDIA_KEY_BINDINGS: Readonly<Record<string, KeyBinding>> = {
  MediaPlayPause: 'toggle',
  ' ': 'toggle',
  k: 'toggle',
  MediaPlay: 'media.play',
  MediaPause: 'media.pause',
  MediaStop: 'media.pause',
  MediaTrackNext: 'media.next',
  n: 'media.next',
  MediaTrackPrevious: 'media.previous',
  p: 'media.previous',
  ArrowLeft: { cmd: 'media.seek', args: { delta: -SEEK_STEP_SECONDS } },
  ArrowRight: { cmd: 'media.seek', args: { delta: SEEK_STEP_SECONDS } },
  ArrowUp: { cmd: 'media.volume', args: { delta: VOLUME_STEP } },
  ArrowDown: { cmd: 'media.volume', args: { delta: -VOLUME_STEP } },
  '<': { rateDelta: -RATE_STEP },
  '>': { rateDelta: RATE_STEP },
};

const MEDIA_SESSION_ACTIONS: Readonly<Record<MediaKeyAction, CommandName>> = {
  play: 'media.play',
  pause: 'media.pause',
  stop: 'media.pause',
  nexttrack: 'media.next',
  previoustrack: 'media.previous',
};

const ok = (message?: string, spoken?: string): CommandResult => ({
  ok: true,
  ...(message ? { message } : {}),
  ...(spoken ? { spoken } : {}),
});

const refuse = (message: string, spoken: string): CommandResult => ({ ok: false, message, spoken });

/** A finite number from a command arg; voice slots arrive as strings. */
function num(v: unknown): number | undefined {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? n : undefined;
}

/**
 * Play, pause, next, previous (P-02), seek, volume and podcast speed (P-03). Registers the
 * `media.*` command handlers (CT-4) so voice, the phone and the keyboard all go through the
 * command registry and behave the same.
 */
@Injectable({ providedIn: 'root' })
export class MediaControlsService {
  readonly #player = inject(MediaPlayerService);
  readonly #registry = inject(CommandRegistryService);

  constructor() {
    registerCommand('media.play', () => Promise.resolve(this.play()));
    registerCommand('media.pause', () => Promise.resolve(this.pause()));
    registerCommand('media.next', () => Promise.resolve(this.next()));
    registerCommand('media.previous', () => Promise.resolve(this.previous()));
    registerCommand('media.seek', (args) => Promise.resolve(this.seek(args)));
    registerCommand('media.volume', (args) => Promise.resolve(this.volume(args)));
  }

  /** Resumes, restarts the current track, or starts the queue; does nothing when there is none. */
  play(): CommandResult {
    if (!this.#player.current() && this.#player.queue().length === 0) {
      return ok('nothing-to-play', SPOKEN_NOTHING_TO_PLAY);
    }
    this.#player.play();
    return ok();
  }

  pause(): CommandResult {
    this.#player.pause();
    return ok();
  }

  /** Skips to the next queued track; with an empty queue playback stops. */
  next(): CommandResult {
    if (this.#player.queue().length === 0) {
      this.#player.stop();
      return ok('end-of-queue', SPOKEN_END_OF_QUEUE);
    }
    this.#player.next();
    return ok();
  }

  /** Restarts the track after 3 s of play, else goes back to the previous track (decision 0008). */
  previous(): CommandResult {
    this.#player.previous();
    return ok();
  }

  /**
   * `media.seek` with `{ seconds }` (absolute) or `{ delta }` (relative, may be negative).
   * Clamped to the track; ignored for live streams.
   */
  seek(args: CommandArgs): CommandResult {
    const seconds = num(args['seconds']);
    const delta = num(args['delta']);
    if (seconds === undefined && delta === undefined) return refuse('bad-args', SPOKEN_BAD_ARGS);
    if (!this.#player.seekable()) return refuse('not-seekable', SPOKEN_NOT_SEEKABLE);
    this.#player.seek(seconds ?? this.#player.progress() + (delta ?? 0));
    return ok();
  }

  /** `media.volume` with `{ level }` (0 to 1) or `{ delta }`; out-of-range values are clamped. */
  volume(args: CommandArgs): CommandResult {
    const level = num(args['level']);
    const delta = num(args['delta']);
    if (level === undefined && delta === undefined) return refuse('bad-args', SPOKEN_BAD_ARGS);
    if (this.#player.current() && !this.#player.volumeControl()) {
      return refuse('no-volume-control', SPOKEN_NO_VOLUME);
    }
    this.#player.setVolume(level ?? this.#player.volume() + (delta ?? 0));
    return ok();
  }

  /** Podcast speed, 0.5x to 3x (clamped). There is no CT-4 command for it yet. */
  setRate(rate: number): CommandResult {
    if (!this.#player.rateAdjustable()) return refuse('not-supported', SPOKEN_NO_RATE);
    this.#player.setRate(rate);
    return ok();
  }

  /** Pauses when playing (or loading), else plays. */
  toggle(): Promise<CommandResult> {
    const busy = this.#player.isPlaying() || this.#player.status() === 'loading';
    return this.#registry.dispatch(busy ? 'media.pause' : 'media.play');
  }

  /** Runs a binding from `MEDIA_KEY_BINDINGS` or a media-session action through the registry. */
  run(binding: KeyBinding): Promise<CommandResult> {
    if (binding === 'toggle') return this.toggle();
    if (typeof binding === 'string') return this.#registry.dispatch(binding);
    if ('rateDelta' in binding) {
      return Promise.resolve(this.setRate(this.#player.rate() + binding.rateDelta));
    }
    return this.#registry.dispatch(binding.cmd, binding.args);
  }
}

function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement
  );
}

/**
 * Binds the keyboard and the OS media keys to the playback commands. Keys with Ctrl/Alt/Meta and
 * keys typed into form fields are ignored; auto-repeat only repeats seek and volume.
 */
@Injectable({ providedIn: 'root' })
export class MediaKeyBindings {
  readonly #controls = inject(MediaControlsService);
  readonly #session = inject(MediaSessionPort);
  readonly #document = inject(DOCUMENT);

  /** Whether the OS media keys are wired (false on kiosk browsers without Media Session). */
  readonly mediaKeysSupported: boolean;

  constructor() {
    const onKey = (e: KeyboardEvent) => this.#onKey(e);
    this.#document.addEventListener('keydown', onKey);

    const actions = Object.keys(MEDIA_SESSION_ACTIONS) as MediaKeyAction[];
    const wired = actions.filter((action) =>
      this.#session.setActionHandler(action, () => {
        void this.#controls.run(MEDIA_SESSION_ACTIONS[action]);
      }),
    );
    this.mediaKeysSupported = wired.length > 0;

    inject(DestroyRef).onDestroy(() => {
      this.#document.removeEventListener('keydown', onKey);
      for (const action of wired) this.#session.setActionHandler(action, null);
    });
  }

  #onKey(e: KeyboardEvent): void {
    if (e.ctrlKey || e.altKey || e.metaKey || isEditable(e.target)) return;
    const binding = MEDIA_KEY_BINDINGS[e.key];
    if (!binding) return;
    e.preventDefault();
    // Holding an arrow keeps seeking or changing volume; holding play/pause or skip does not repeat.
    if (e.repeat && (typeof binding === 'string' || 'rateDelta' in binding)) return;
    void this.#controls.run(binding);
  }
}

/** The player plus its command handlers, queue commands, saved positions and queue, keyboard bindings and media keys (P-01a, P-02, P-04, P-08). */
export function provideMediaControls(): EnvironmentProviders {
  return makeEnvironmentProviders([
    provideMediaPlayer(),
    provideEnvironmentInitializer(() => {
      inject(MediaControlsService);
      inject(QueueCommandsService);
      inject(PlaybackStore);
      inject(MediaKeyBindings);
    }),
  ]);
}
