# S-01 kiosk hardware and DRM spike: test kit

Throwaway harness for [S-01](../../docs/backlog/stories/S-01.md). It gathers the evidence for
[decision 0002](../../docs/decisions/0002-kiosk-hardware-and-spotify.md). Node built-ins only; no packages added.

| File | What it does |
| --- | --- |
| `collector.mjs` | Serves the pages on `127.0.0.1:8090`, takes page heartbeats, samples CPU, memory, Chromium RSS, temperature and Pi throttling every 60 s into `results/<device>/`. Logs restarts, heartbeat gaps and page errors. |
| `public/soak.html` | Mirror-like steady load: ticking clock, rotating list with fades, canvas animation, optional looping muted YouTube video. Heartbeat every 10 s (session id, uptime, JS heap, FPS, long tasks, errors). |
| `public/media.html` | Widevine (EME) probe, Spotify sign-in (PKCE), Web Playback SDK, Spotify Connect fallback, YouTube IFrame, microphone level and audio devices. Saves a JSON record to the collector. |
| `public/providers.js` | Throwaway `MediaProvider` (CT-2) adapters for the SDK, Connect and YouTube, type-checked against `contracts/services.ts`. |
| `summarise.mjs` | Turns the raw files into `results/summary.md` with a pass/fail per device. |
| `lib/metrics.mjs` | Pure parsing and summary logic, unit-tested. |

Checks:

```
node --test "spikes/s01-kiosk/**/*.test.mjs"
npx tsc -p spikes/s01-kiosk/tsconfig.json
```

## Candidates

Run every step on both: a **Raspberry Pi 5** (64-bit Raspberry Pi OS, Chromium from the OS repo) and a **mini PC** (x86-64, e.g. N100 class, Debian/Ubuntu with Google Chrome or Chromium). Mount each the way it will sit behind the glass: closed frame, no extra airflow.

## 1. Kiosk boot (record time to first paint)

Copy the repo (or just `spikes/s01-kiosk`) onto the device, Node 24+ installed, then:

```
node spikes/s01-kiosk/collector.mjs --device pi5          # or --device minipc
chromium --kiosk --noerrdialogs --disable-infobars --no-first-run \
  --autoplay-policy=no-user-gesture-required --check-for-update-interval=31536000 \
  http://127.0.0.1:8090/soak.html
```

Use `chromium-browser` or `google-chrome` where that is the binary name. Note: cold power-on to clock visible (stopwatch), whether the cursor shows, and any first-run or keyring prompts. F-02 builds the real autostart; this only proves the flags work.

## 2. 24-hour soak (AC1)

Leave `soak.html` running at least 24 hours, ideally with `?youtube=<an embeddable video id>` for a second run to include media decode. Do not touch the device. Then:

```
node spikes/s01-kiosk/summarise.mjs pi5 minipc
```

Pass thresholds (in `lib/metrics.mjs`, `verdict`): at least 24 h, no restarts or heartbeat gaps, no throttling, peak temperature under 80 °C, average CPU at most 50 %, JS heap growth at most 2 MB/h, FPS never under 20. Thermal, voltage and throttle data come from `/sys/class/thermal` and `vcgencmd get_throttled` (Pi only). Chromium RSS comes from `ps`.

## 3. Media and DRM (AC2)

With the collector running, open `http://127.0.0.1:8090/media.html` **in the same kiosk browser build** (open it without `--kiosk` so you can type).

1. **Widevine**: shown automatically. Raspberry Pi OS ships Chromium with `libwidevinecdm0`; if it shows NOT available, install that package and re-test, and record both results.
2. **Spotify sign-in**: create an app at developer.spotify.com, add the redirect URI shown on the page (`http://127.0.0.1:8090/media.html`; Spotify accepts loopback IPs, not `localhost`), add your account under *Users and Access*, paste the client id and sign in with a Premium account. The token stays in page memory only.
3. **Web Playback SDK**: paste a `spotify:track:…` URI, Connect, Play. Pass = it plays audibly and the position advances 5 s. Try pause, seek and volume. `initialization_error` usually means EME/Widevine failed.
4. **Connect fallback**: open Spotify on a phone or speaker, List devices, pick it, Play there. Pass = the remote device plays and the position advances.
5. **YouTube**: paste any embeddable video id, Load and play. Pass = playback and the position advances.
6. **Microphone and speaker**: Test microphone (speak from 2 m), note the peak level and whether sound from the speaker is clear behind the glass. Write display output (1080p or 4K at 60 Hz, rotated to portrait) in Notes.
7. **Save results**. The record lands in `results/<device>/media-*.json`.

## 4. Decide (AC3)

Copy the soak summary table and media results into decision 0002, pick the hardware and the Spotify approach, and update the size of F-02 and P-06b if the findings change them. Commit `results/` with the decision as the evidence. Then set S-01 to `done`.
