import { DOCUMENT, Injectable, inject } from '@angular/core';

/** The parts of `<audio>` the audio provider uses, so tests can hand it a fake. */
export type AudioElementLike = Pick<
  HTMLAudioElement,
  | 'src'
  | 'preload'
  | 'currentTime'
  | 'duration'
  | 'volume'
  | 'playbackRate'
  | 'error'
  | 'play'
  | 'pause'
  | 'load'
  | 'addEventListener'
  | 'removeEventListener'
>;

/** Creates the audio element (browser API behind an injectable, see AGENTS.md). */
@Injectable({ providedIn: 'root' })
export class AudioElementFactory {
  readonly #document = inject(DOCUMENT);

  create(): AudioElementLike {
    return this.#document.createElement('audio');
  }
}
