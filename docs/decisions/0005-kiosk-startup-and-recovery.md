# 0005: Kiosk start-up and self-recovery

- Status: accepted (device timing still to be confirmed, see F-02 `## Blocked`)
- Date: 2026-12-06
- Story: F-02

## Context
The mirror must start by itself on power-on, never show a cursor or a browser prompt, and recover from errors and lost network without anyone touching it. The hardware (Raspberry Pi 5 or x86 mini PC) is still open in S-01 / decision 0002, so the device side has to work on both.

## Decision
**Device side (`ops/kiosk`)**
- One bash launcher, `mirror-kiosk.sh`, started by the desktop session of an auto-login user: an XDG autostart entry, plus a line in `~/.config/labwc/autostart` on Raspberry Pi OS (labwc). Chosen over a systemd user service because a graphical session's `DISPLAY`/`WAYLAND_DISPLAY` are reliably set there on both candidates; systemd's `graphical-session.target` is not activated by every desktop.
- The launcher relaunches Chromium in a loop when it exits or crashes (browser-level recovery). In-page problems are handled by the app.
- The "restore pages?" bubble after a power cut is prevented by rewriting `exit_type`/`exited_cleanly` in the profile's `Preferences` before each launch, plus `--hide-crash-restore-bubble`. A dedicated profile directory keeps this away from any desktop browsing.
- Cursor: `cursor: none` on the mirror page (already in the shell), plus `unclutter` on X11 when installed.
- It waits at most 40 s for the app URL (default `http://127.0.0.1:3000/`, where the F-04 proxy is expected to serve the build), then starts the browser anyway, to stay inside the 60 s boot budget.
- Tests: `npm run test:kiosk` (node:test, no new dependency) checks flags, syntax and a dry run against a fake profile.

**App side (`src/app/core/offline`)**
- `BrowserRuntime` wraps `navigator.onLine`, online/offline events, `location.reload`, `sessionStorage` and the clock. It lives in core/offline, not in `contracts/services.ts`, because F-02 makes no contract changes. It can be promoted to a contract additively later.
- **Unrecoverable** means: a `FatalError`, a failed lazy-chunk load, or an error storm (5 uncaught errors in 30 s). A single ordinary error is only logged, because reloading on every error can loop forever. Reload happens 5 s later, or 25 s if the last fatal reload was under 2 minutes ago (back-off, still within AC2's 30 s). A failed Angular bootstrap reloads after 10 s from `main.ts`.
- A nightly reload at 03:30 local time limits slow memory leaks.
- **Connectivity** uses the browser's online state and events. While offline it re-checks every 60 s (AC3) and an "Offline · retrying every minute" note shows in the corner. There is no internet probe yet; once F-04 has a health endpoint, `ConnectivityService.check()` can also probe it.

## Consequences
- AC1 (power-on to full screen with no cursor in 60 s) and the restore-prompt edge case can only be confirmed on the chosen device; the README lists the steps.
- Ubuntu's snap Chromium cannot write to hidden folders in `$HOME`. Use a `.deb` Chromium/Chrome or set `MIRROR_PROFILE_DIR` to a non-hidden path.
- Data services (weather, news) should watch `ConnectivityService.online` to refresh when the network returns.
