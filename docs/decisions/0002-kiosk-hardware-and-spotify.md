# 0002: Kiosk hardware and Spotify approach

- Status: **proposed** (awaiting hardware results)
- Date: 2026-12-06
- Story: S-01

## Context
The mirror runs kiosk Chromium 24/7 behind glass in a closed frame. Two choices block later work:
- **Hardware**: Raspberry Pi 5 or an x86-64 mini PC. Affects F-02 (kiosk start-up) and the V5 voice stories (microphone and speaker).
- **Spotify**: in-browser playback through the Web Playback SDK needs Widevine DRM, which is often missing or flaky on ARM Chromium. The fallback is to remote-control a Spotify Connect device through the Web API. Affects P-06b.

The test kit and method are in `spikes/s01-kiosk/README.md`. Raw evidence goes in `spikes/s01-kiosk/results/`.

## Results

### Soak (24 h, AC1)
_Paste `spikes/s01-kiosk/results/summary.md` here._

| Device | Hours | CPU % | Memory MB | Chromium RSS MB | Heap growth MB/h | FPS min | Temp °C (avg / max) | Throttled | Restarts / gaps | Verdict |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Raspberry Pi 5 | | | | | | | | | | |
| Mini PC | | | | | | | | | | |

### Boot and display
| Device | Power-on to clock (s) | Kiosk flags OK | 1080x1920 portrait | 4K output |
| --- | --- | --- | --- | --- |
| Raspberry Pi 5 | | | | |
| Mini PC | | | | |

### Media (AC2)
| Device | Widevine (robustness) | Spotify Web Playback SDK | Spotify Connect fallback | YouTube IFrame |
| --- | --- | --- | --- | --- |
| Raspberry Pi 5 | | | | |
| Mini PC | | | | |

### Voice hardware (for V5)
| Device | Microphone used, peak level at 2 m | Speaker audible behind glass | Notes |
| --- | --- | --- | --- |
| Raspberry Pi 5 | | | |
| Mini PC | | | |

## Decision
_To fill in after the results:_
- Hardware: …
- Spotify approach: **SDK in the kiosk** if it passed on the chosen device; otherwise **Spotify Connect control** (the mirror shows now-playing and sends commands; audio comes from a Connect speaker or phone).

## Consequences and estimate changes (AC3)
| Story | Current size | New size | Why |
| --- | --- | --- | --- |
| F-02 | 5 | | |
| P-06b | 5 | | e.g. Connect-only drops the SDK work, but adds polling for state (about 1 request every 5 s while playing) and device selection |
