# 0017: Night dimming, idle dimming and pixel shift

- Status: accepted
- Date: 2026-12-07
- Story: F-03

## Decision
- **`settings.dim.level` is the night brightness** (default 0.3 = 30 %), matching "brightness drops to the configured level". `DimApi.level` stays the amount of dimming (decision 0009), so `DimService` exposes `1 - dim.level` inside the window and the shell keeps applying `brightness(1 - level)`.
- **Night window** `[startTime, endTime)` on the wall clock; `start > end` crosses midnight and `start === end` means no window. It is checked every 15 s and at once on a settings change. Because it compares wall-clock minutes, a DST change inside the window needs no special case.
- **Time zone.** The device's zone by default. `DIM_TIME_ZONE` (an IANA name) overrides it when the household's zone differs from the kiosk OS. There is no settings key for it, so CT-1 is unchanged.
- **Idle dimming.** With no keyboard, pointer, touch or wheel input (or a `DimService.wake()` call from a later feature such as voice) for 15 min, brightness drops to 50 %. Any input restores it. The stronger of night and idle dimming wins. Without a presence sensor, input is the only signal of someone at the mirror.
- **Pixel shift.** Every 5 min the whole mirror moves to a new random integer offset within ±10 px on each axis, never staying on the same offset. The shell eases `transform` over 3 s and `filter` over 10 s. Its padding (5vmin, 54 px at 1080x1920) is wider than the shift, so content never leaves the screen.
- `DIM_API` now defaults to `DimService`, so no app-config change is needed.

## Consequences
- Intervals, idle time and idle brightness are constants in `core/dim/dim.service.ts`. Making them owner-settable would be an additive CT-1 change in its own story.
