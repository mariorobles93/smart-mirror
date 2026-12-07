import { DOCUMENT, Injectable, inject } from '@angular/core';

/** The media-key actions the mirror handles. */
export type MediaKeyAction = 'play' | 'pause' | 'stop' | 'nexttrack' | 'previoustrack';

/**
 * The OS media-key bridge (`navigator.mediaSession`) behind an injectable, so tests can mock it
 * (AGENTS.md). Kiosk browsers without the Media Session API, or without a given action, are
 * reported as unsupported instead of throwing.
 */
@Injectable({ providedIn: 'root' })
export class MediaSessionPort {
  readonly #session: MediaSession | null =
    inject(DOCUMENT).defaultView?.navigator.mediaSession ?? null;

  get supported(): boolean {
    return this.#session !== null;
  }

  /** Sets (or with `null` clears) the handler for an action. Returns false when unsupported. */
  setActionHandler(action: MediaKeyAction, handler: (() => void) | null): boolean {
    if (!this.#session) return false;
    try {
      this.#session.setActionHandler(action, handler);
      return true;
    } catch {
      return false; // this action is not supported by the browser
    }
  }
}
