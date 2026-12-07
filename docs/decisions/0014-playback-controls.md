# 0014: Playback controls, keyboard and media keys

- Status: accepted
- Date: 2026-12-07
- Story: P-02

## Decision
- **Everything goes through the command registry.** `MediaControlsService` registers `media.play`, `media.pause`, `media.next` and `media.previous` (CT-4). Keyboard keys and OS media keys dispatch those commands rather than calling the player, so a key, the phone and voice behave the same.
- **Next with an empty queue stops** (`player.stop()`) and answers `{ ok: true, message: 'end-of-queue' }` with a spoken line. It is not an error.
- **Play with nothing selected** starts the queue when there is one; otherwise it does nothing and answers `{ ok: true, message: 'nothing-to-play' }`.
- **Previous** keeps the player's rule from decision 0008 (restart after more than 3 s, else the previous track).
- **Keyboard bindings:** Space, `k` and MediaPlayPause toggle; MediaPlay; MediaPause and MediaStop pause; `n` / MediaTrackNext; `p` / MediaTrackPrevious. Arrow keys are left free for seek (P-03). Auto-repeat, Ctrl/Alt/Meta combinations and keys typed into form fields are ignored.
- **Rapid presses** are not debounced: each press is one command, and the player's last-call-wins token (0008) keeps overlapping loads consistent. Only key auto-repeat is dropped.
- **Media keys** use `navigator.mediaSession` behind the injectable `MediaSessionPort`. Missing API or unsupported actions are reported (`mediaKeysSupported`) instead of throwing; the keyboard still works.

## Consequences
- `provideMediaControls()` (player, commands, key bindings) replaces `provideMediaPlayer()` in the app config; P-05 adds it when the now-playing widget arrives.
