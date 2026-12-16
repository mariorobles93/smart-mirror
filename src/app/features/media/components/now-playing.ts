import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { AudioProvider } from '../services/audio.provider';
import { MediaControlsService, MediaKeyBindings } from '../services/media-controls.service';
import { MediaPlayerService } from '../services/media-player.service';

/** After this long (ms) paused or stopped, the widget fades out. */
export const NOW_PLAYING_IDLE_FADE_MS = 30_000;

/** `m:ss` (or `h:mm:ss`) for a number of seconds. */
export function formatTime(seconds: number): string {
  const total = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/**
 * Starts the media feature the first time the widget loads: the audio provider, the playback
 * commands and the keyboard / media-key bindings. Done here rather than in the app config so the
 * player stays out of the initial bundle (decision 0015).
 */
function startMedia(): void {
  inject(MediaPlayerService).registerProvider(inject(AudioProvider));
  inject(MediaControlsService);
  inject(MediaKeyBindings);
}

/**
 * Cover art, title, artist and progress of what is playing (P-05). Fades out after 30 s paused or
 * stopped and comes back when playback resumes or the track changes.
 */
@Component({
  selector: 'app-now-playing',
  templateUrl: './now-playing.html',
  styleUrl: './now-playing.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.faded]': 'faded()',
    '[attr.aria-hidden]': 'faded() || !track()',
  },
})
export class NowPlaying {
  readonly #player = inject(MediaPlayerService);

  protected readonly track = this.#player.current;
  protected readonly isPlaying = this.#player.isPlaying;
  protected readonly progress = this.#player.progress;
  protected readonly duration = computed(
    () => this.#player.duration() || this.track()?.durationSec || 0,
  );
  protected readonly percent = computed(() => {
    const d = this.duration();
    return d > 0 ? Math.min(100, Math.max(0, (this.progress() / d) * 100)) : 0;
  });
  protected readonly elapsedText = computed(() => formatTime(this.progress()));
  protected readonly durationText = computed(() => formatTime(this.duration()));

  /** Artwork that failed to load, by URL, so a broken image falls back to the placeholder. */
  readonly #brokenArtwork = signal<string | null>(null);
  protected readonly artworkUrl = computed(() => {
    const url = this.track()?.artworkUrl;
    return url && url !== this.#brokenArtwork() ? url : null;
  });

  readonly #faded = signal(false);
  protected readonly faded = computed(() => !this.track() || this.#faded());

  constructor() {
    startMedia();

    // Paused or stopped for 30 s: fade. Playing again, or a new track (even mid-fade): show.
    effect((onCleanup) => {
      const playing = this.isPlaying();
      this.track(); // a track change restarts the timer
      untracked(() => this.#faded.set(false));
      if (playing) return;
      const timer = setTimeout(() => this.#faded.set(true), NOW_PLAYING_IDLE_FADE_MS);
      onCleanup(() => clearTimeout(timer));
    });
  }

  protected onArtworkError(url: string): void {
    this.#brokenArtwork.set(url);
  }
}
