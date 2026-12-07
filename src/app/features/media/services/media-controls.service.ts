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
import { CommandRegistryService, registerCommand } from '../../../core/commands';
import { MediaPlayerService, provideMediaPlayer } from './media-player.service';
import { MediaSessionPort, type MediaKeyAction } from './media-session';

export const SPOKEN_NOTHING_TO_PLAY = "There's nothing to play.";
export const SPOKEN_END_OF_QUEUE = "That's the end of the queue.";

/** Keyboard keys (`KeyboardEvent.key`) and the command each one runs. Space toggles play/pause. */
export const MEDIA_KEY_BINDINGS: Readonly<Record<string, CommandName | 'toggle'>> = {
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

/**
 * Play, pause, next and previous (P-02). Registers the `media.*` command handlers (CT-4) so voice,
 * the phone and the keyboard all go through the command registry and behave the same.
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

  /** Pauses when playing (or loading), else plays. */
  toggle(): Promise<CommandResult> {
    const busy = this.#player.isPlaying() || this.#player.status() === 'loading';
    return this.#registry.dispatch(busy ? 'media.pause' : 'media.play');
  }

  /** Runs a binding from `MEDIA_KEY_BINDINGS` or a media-session action through the registry. */
  run(target: CommandName | 'toggle'): Promise<CommandResult> {
    return target === 'toggle' ? this.toggle() : this.#registry.dispatch(target);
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
 * Binds the keyboard and the OS media keys to the playback commands. Key auto-repeat, keys with
 * Ctrl/Alt/Meta and keys typed into form fields are ignored.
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
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey || isEditable(e.target)) return;
    const target = MEDIA_KEY_BINDINGS[e.key];
    if (!target) return;
    e.preventDefault();
    void this.#controls.run(target);
  }
}

/** The player plus its command handlers, keyboard bindings and media keys (P-01a, P-02). */
export function provideMediaControls(): EnvironmentProviders {
  return makeEnvironmentProviders([
    provideMediaPlayer(),
    provideEnvironmentInitializer(() => {
      inject(MediaControlsService);
      inject(MediaKeyBindings);
    }),
  ]);
}
