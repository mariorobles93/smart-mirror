# 0008: Media player core and audio provider

- Status: accepted
- Date: 2026-12-06
- Story: P-01a

## Decision
- **One service, pluggable providers.** `MediaPlayerService` (implements `PlayerApi`) holds all player state in signals and picks the provider by `track.provider`. Providers register with `registerProvider`; re-registering an id replaces the old one. A track whose provider is not registered fails like any other error. `provideMediaPlayer()` registers the HTML5 `AudioProvider`; P-02/P-05 add it to the app config when the player UI arrives.
- **Extra signals** beyond `PlayerApi` (additive, not in the contract): `status` (`idle | loading | playing | paused | error`), `error` (`{ trackId, message }`), `duration`, `rate`, and a `stop()` method. `isPlaying` is `status === 'playing'`.
- **Ranges.** Volume 0 to 1 (HTML5 scale), rate 0.5 to 3, seek clamped to 0..duration; out-of-range values are clamped, not rejected. Volume and rate are re-applied to each provider after it loads.
- **Two sources at once: last call wins.** Every start bumps a token; a load that finishes after a newer `play(track)` (or a pause while loading) is ignored, and the previously active provider is paused before the new one loads. Events from any provider other than the active one are ignored.
- **Errors.** A load failure, a rejected `play()` (for example autoplay policy), or a provider `error` event records `error` and moves to the next queued track; with an empty queue playback stops with `status: 'error'`. The error stays visible while the next track plays.
- **Progress flood.** The audio provider emits at most one progress event per 250 ms; the service applies the same limit to every provider but always accepts jumps of more than 1 s (seeks).
- **Unexpected end of stream.** The audio provider reports `ended` more than 2 s before the known duration as an error, so the error policy above applies.
- **Load timeout** 15 s for the audio provider.
- **previous()** restarts the track when more than 3 s have played, else returns to the last track (history of 50) and puts the current one back at the head of the queue.

## Consequences
- New sources (YouTube P-06, Spotify P-06b) only implement `MediaProvider` and register; `FakeMediaProvider` in `features/media/services/testing.ts` is the model for tests.
- Ducking (`DuckingApi`) is not part of this story; it will scale the volume signal rather than call providers directly.
