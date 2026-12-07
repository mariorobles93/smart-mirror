# 0016: Clock ticking, greeting hours and locale

- Status: accepted
- Date: 2026-12-07
- Story: U-01

## Decision
- **Ticking.** The clock re-reads the wall clock (`ClockSource`, injectable for tests) every second, aligned just after the second, rather than sleeping until the next minute. A device clock that jumps (NTP correction, DST change, resume from sleep) or midnight shows within a second. The signal ignores updates within the same minute, so the view only re-renders once a minute. No seconds are shown: less motion on the glass.
- **Greeting hours.** Morning 05:00 to 11:59, afternoon 12:00 to 17:59, evening 18:00 to 04:59. There is no "Good night", which reads as a goodbye.
- **Locale.** `AppSettings` has no locale field and CT-1 stays unchanged, so the `MIRROR_LOCALE` token defaults to the kiosk browser's language (set on the device with Chromium's `--lang` flag). A missing or unsupported value falls back to en-US. Dates use `Intl.DateTimeFormat` (weekday, day, month, year); times use the settings' `clockFormat` (`h23` or `h12`, with the locale's AM/PM shown smaller).
- **DST** needs no special code: formatting reads the Date's local fields in the device's time zone.

## Consequences
- A per-household locale setting would be an additive CT-1 change (`locale?: string`) in its own story; `MIRROR_LOCALE`'s factory would then read it.
