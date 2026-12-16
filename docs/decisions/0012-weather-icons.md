# 0012: Weather icons (Meteocons, vendored)

- Status: accepted
- Date: 2026-12-07
- Story: W-04

## Decision
- **Icon set.** Monochrome static Meteocons by Bas Milius (MIT), from `basmilius/weather-icons` at commit `0ccc40f`, folder `production/monochrome/svg-static`. They are **vendored** as SVG files under `public/assets/icons/weather/meteocons/` with the LICENSE and a README naming the source, not added as an npm dependency: only the 48 icons the mapping can return are copied (about 94 kB), nothing enters the JS bundle, and they work offline on the kiosk.
- **Recoloured.** The icons draw black strokes (`#000`), which vanish on the mirror. The vendored copies use `#f2f2f2` (`--mirror-text`) instead. A spec fails if a mapped icon is missing or contains black.
- **Mapping.** `IconMapperService.getIcon(id, isNight)` (implements `IconMapper`, CT-2) returns the icon URL. Every documented OpenWeather ID has its own entry (light rain shows sun or moon behind cloud, heavy rain the "extreme" variant, freezing rain and rain-and-snow sleet; atmosphere codes get mist, smoke, haze, dust, fog, wind or tornado). An ID OpenWeather adds later gets its group's icon (by hundreds; 80x for clouds). Anything else, including non-integers, gets `not-available`. It never throws.
- **Night.** `isNightAt(time, sunrise, sunset, iconCode?)` decides from sunrise and sunset, comparing the time with the daylight window repeated every 24 h, so forecast times on later days work without the next day's sunrise. With missing or invalid times (or polar day/night) it falls back to the icon code's `d`/`n` suffix. `iconFor(condition, isNight?)` is a shortcut that uses the suffix when no flag is given.
- **Swappable.** The set is the `WEATHER_ICON_SET` token: `basePath`, `extension` and optional per-icon file `rename`. Another set is provided at the feature route without touching the mapping.
- **Load failure.** `fallbackIcon` is the URL of `not-available`; widgets (W-01..W-03) set it from the `<img>` `(error)` handler.

## Consequences
- Adding an icon to the mapping means downloading it from the same folder and applying the same colour change (see the folder README); the asset spec catches a missing file.
- Icon URLs are relative to `<base href="/">`.
