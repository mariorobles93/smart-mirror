# 0018: Seek, volume and podcast speed

- Status: accepted
- Date: 2026-12-07
- Story: P-03

## Decision
- **Command args.** `media.seek` takes `{ seconds }` (absolute) or `{ delta }` (relative, may be negative). `media.volume` takes `{ level }` (0 to 1) or `{ delta }`. Numbers may arrive as strings (voice slots). With neither arg the handler answers `{ ok: false, message: 'bad-args' }`. Out-of-range values are clamped, as decision 0008 already does in the player.
- **Live streams.** A track with no known duration counts as live. `seekable` is false, the player ignores `seek()` (and so a `previous()` restart), and the command answers `not-seekable` with a spoken reason. A file whose duration is not known yet also cannot seek until its metadata arrives.
- **Speed is podcasts only.** The player keeps the chosen rate but applies it only to podcast tracks; music and video play at 1x, and the speed comes back on the next podcast. `rateAdjustable` lets the UI hide the control. CT-4 has no speed command, so speed is `MediaControlsService.setRate()` plus the `<` / `>` keys (±0.25x).
- **Providers without volume control.** CT-2's `MediaProvider` has no way to say this, so a feature-local optional `volumeControl = false` (the `VolumeCapability` interface) marks such a provider, and a provider whose `setVolume` throws is treated the same. The player then never calls `setVolume` on it, `volumeControl` is false, and `media.volume` answers `no-volume-control`.
- **Keys.** ←/→ seek ±10 s, ↑/↓ volume ±0.1. Holding an arrow repeats; holding any other key does not.

## Consequences
- If more providers need capability flags, a later contract change could add an optional `capabilities` field to `MediaProvider` (additive, CT-6) and retire `VolumeCapability`.
