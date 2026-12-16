# 0015: Now-playing widget and lazy media start-up

- Status: accepted
- Date: 2026-12-07
- Story: P-05

## Decision
- **Placement.** `<app-now-playing>` registers in the `media` zone with `provideMirrorWidgets` in `app.config.ts` (decision 0009), loaded lazily.
- **Media starts with the widget, not in the app config.** The widget's constructor registers the audio provider and creates `MediaControlsService` and `MediaKeyBindings` (decision 0014). This keeps the player, the commands and the key bindings in the widget's lazy chunk instead of the initial bundle. It replaces the "add `provideMediaControls()` to the app config" note in 0014; `provideMediaControls()` stays for tests and for a future non-mirror screen.
- **Auto-hide.** Paused, stopped or errored for 30 s (`NOW_PLAYING_IDLE_FADE_MS`): the widget fades out over 2 s (opacity) and is `aria-hidden`. Playing again or a new track, even mid-fade, brings it back and restarts the timer. With no track the widget is hidden.
- **Long titles are truncated** with an ellipsis (full text in the `title` attribute). No marquee: constant motion draws the eye on a mirror and keeps the same pixels lit.
- **Artwork** is dimmed with `--mirror-media-brightness` and outlined. Missing artwork, or artwork that fails to load, shows an outlined music-note placeholder.
- **Progress bar** is two borders (a dim track and a light fill), not a filled panel (F-01).

## Consequences
- The initial bundle is now about 255 kB, over the 250 kB warning budget (the error budget, 350 kB, still holds). The growth is Angular runtime code that the lazy widget's template needs, which esbuild places in the shared initial chunk. A later story should either raise the warning budget on purpose or trim the initial bundle.
