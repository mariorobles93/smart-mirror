# 0022: Units and time pipes

- Status: accepted
- Date: 2026-12-07
- Story: W-05

## Decision
- **Metric on the wire, convert in the app.** Temperatures arrive in °C and wind speed in m/s (OpenWeather `units=metric`, decision 0004). The weather proxy must always ask for metric, whatever `settings.units` says, so switching units is a client-side conversion and never a new fetch.
- **Three standalone pipes in `shared/pipes`.** `temperature` (°C to "21°C" / "70°F"), `speed` (m/s to "18 km/h" / "11 mph") and `clockTime` (ISO 8601 string or Date to "19:05" / "7:05 PM", with an optional IANA time zone such as the forecast's `timezone`). They read `SettingsService.settings()` (`SettingsApi`, CT-2) and are impure, so a settings change shows on the next render with no reload; each call is a few arithmetic steps or one `Intl` format.
- **Rounding.** Convert from the exact source value and round once, to whole numbers, at display. Never convert an already rounded number (21.5 °C is 71 °F, not 72). "-0" shows as "0".
- **Mixed preferences.** `AppSettings.units` is one switch (metric or imperial), and CT-1 stays unchanged. Each pipe takes an optional unit argument (`| speed: 'mph'`) that overrides it, so a widget can show °C with mph. A per-quantity setting would be an additive CT-1 change in its own story; the pipes would then read it as their default.
- **Missing values** (null, undefined, NaN, an invalid date) show "--". An unknown time zone falls back to the device's.
- **Locale.** `clockTime` uses the kiosk browser's language like the clock (0016). The helper is duplicated in `shared/pipes` rather than imported from `features/clock`, because shared code must not depend on a feature; moving `MIRROR_LOCALE` into `shared/` is a later clean-up.

## Consequences
- Widgets (weather W-02..W-04, the clock) should use these pipes rather than formatting numbers themselves; the clock keeps its own split time/AM-PM formatting for now.
