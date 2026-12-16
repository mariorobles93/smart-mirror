# 0023: Resume position and saved queue

- Status: accepted
- Date: 2026-12-07
- Story: P-08

## Decision
- **`PlaybackStore`** (features/media/services) keeps two `localStorage` entries through `LocalStore`: `mirror.playback.positions` (position per track id plus a list of finished ids) and `mirror.playback.queue` (current track and queue). Both are versioned JSON (`v: 1`). Anything unreadable, or a track that fails the `MediaTrack` shape check (`toTrack`, P-04), is dropped, so cleared or corrupt storage just means starting empty.
- **Only podcasts resume.** Music and video start from the top, which is what people expect from songs and clips.
- **When positions are written:** on pause, stop, error and track change, and at most every 10 s while playing (driven by the player's progress updates, so there is no extra timer). Positions under 5 s are not saved, so tapping an episode does not wipe an earlier position.
- **Resume** happens once per start of a track, as soon as it plays with a known duration, 2 s before the saved spot to pick up the thread. To tell starts apart (including a restart of the same track), the player gained a feature-local `startId` signal that counts starts; CT-2 is unchanged.
- **Finished.** At 95% or more an episode is marked finished, its position is dropped and it starts from 0 next time. A saved position at or beyond 95% of a track's new duration (a re-cut episode, or one longer than the new file) is treated the same.
- **Restore, not play.** On start the saved current track and queue go back through `MediaPlayerService.restore()`, which leaves the player idle; `play()` then starts the current track and resumes it. `restore` never overwrites a session that is already playing or queued.
- **Episodes removed from their feed** fail to load and follow the player's error policy (next track, 0008); `forget(id)` drops their saved position. Positions are capped at 200 (oldest dropped), finished ids at 200.

## Consequences
- The podcast feature can show "finished" and "resume at" from `isFinished` / `position`, and should call `forget` when an episode leaves its feed.
