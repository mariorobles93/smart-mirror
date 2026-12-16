# 0006: Central settings storage, sync and defaults

- Status: accepted
- Date: 2026-12-06
- Story: F-05

## Decision
**Source of truth.** The proxy keeps settings in one JSON file (`SETTINGS_FILE`, default `data/settings.json`, git-ignored). In V1 the owner can edit that file by hand; GET reads it on every request, so a hand edit shows up at the next app start. The V2 companion page will write it through `PUT /api/settings`.

**Route without a framework.** The proxy itself is F-04 and is not built yet, so `server/routes/settings/settings-route.mjs` is a plain `(req, res) => Promise<boolean>` handler on `node:http` types that F-04 mounts in whatever server it chooses. Writes go to a temp file and are renamed into place, one after another, so a crash never leaves half a file and **the last write wins** when two edits race (no merge, no conflict error; acceptable for a single-owner mirror).

**One validator for both sides.** `src/app/core/config/settings-schema.ts` holds the defaults, `validateSettings` (strict, readable messages) and `normalizeSettings` (field by field: missing or invalid top-level fields take their default, unknown keys are dropped). The proxy imports the same `.ts` file with Node's built-in type stripping (Node 24), so the file must stay free of runtime imports and non-erasable syntax. Node warns that the root `package.json` has no `"type"`; `npm run test:server` silences that one warning with `--disable-warning=MODULE_TYPELESS_PACKAGE_JSON`, and F-04 should start the proxy the same way (setting `"type": "module"` at the root would break the CommonJS `eslint.config.js`).

**App side.** `SettingsService` (implements `SettingsApi`) starts synchronously from a `localStorage` cache (via the injectable `LocalStore`), so the mirror renders the owner's settings even when the proxy is down, then `load()` adopts the proxy's copy at start-up without blocking the first render. A change that could not be sent is cached as unsynced and re-sent at the next start instead of being overwritten by the older server copy. Replies that arrive after a newer local change are ignored. `update()` patches top-level keys whole (as `Partial<AppSettings>` implies); invalid results are refused, the previous value kept, and the reason exposed on an extra `error` signal (outside the contract, additive to the service only).

**HTTP.** `provideHttpClient(withFetch())` from `@angular/common` (already a dependency), added to `app.config.ts`. No new packages.

**Defaults.** metric, 24h clock, London (51.5074, -0.1278), news GB/en with no categories, weather every 15 min and news every 30 min, dimming 23:00 to 06:00 at 0.3. W-06 (location setup) replaces the placeholder location.

**Limits.** Refresh intervals are whole minutes from 1 to 1440; country is two upper-case letters, language `xx` or `xx-YY`; dim times `HH:MM`; dim level 0 to 1; lat/lon in range; location name not blank.

## Consequences
- F-04 mounts `createSettingsRoute()` and should start Node with the warning flag above.
- Any new `AppSettings` field needs a default and a check in `settings-schema.ts` (the `Record<keyof AppSettings, Check>` type makes the compiler insist on the check).
- There is no settings screen in V1; the `error` signal is ready for the V2 companion page.
