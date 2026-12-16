# Kiosk start-up (F-02)

Starts the mirror full screen at power-on and keeps it running. Decision: [0005](../../docs/decisions/0005-kiosk-startup-and-recovery.md).

| File | What it does |
| --- | --- |
| `mirror-kiosk.sh` | Waits up to 40 s for the app, clears Chromium's crash-restore flags, hides the cursor (X11), runs Chromium in kiosk mode and relaunches it if it exits or crashes. |
| `mirror-kiosk.desktop` | XDG autostart entry that runs the launcher at login. |
| `kiosk.env.example` | Settings (app URL, wait, browser binary, profile folder). Copied to `~/.config/smart-mirror/kiosk.env`. |
| `install.sh` | Installs the above for the current user; adds a line to `~/.config/labwc/autostart` on Raspberry Pi OS. |
| `kiosk.test.mjs` | `npm run test:kiosk`. |

The app itself reloads after unrecoverable errors, reloads nightly at 03:30 and shows an offline note while the network is down (`src/app/core/offline`).

## Set up a device (once)

1. OS: Raspberry Pi OS (64-bit, desktop) or Debian/Ubuntu desktop. Install Chromium (`sudo apt install chromium` or `chromium-browser`), `curl`, and on X11 `unclutter`. On Ubuntu, avoid the snap Chromium or set `MIRROR_PROFILE_DIR` to a non-hidden folder.
2. Desktop auto-login: Raspberry Pi OS `sudo raspi-config nonint do_boot_behaviour B4`; GNOME: Settings › Users › Automatic login.
3. Screen blanking off: Raspberry Pi OS `sudo raspi-config nonint do_blanking 1`; GNOME: Settings › Power › Screen Blank › Never.
4. Portrait: rotate the display in the desktop's screen settings (1080x1920).
5. The app must be served on the device at `MIRROR_URL` (default `http://127.0.0.1:3000/`), started at boot.
6. Run `ops/kiosk/install.sh`, then reboot.

Log: `~/.cache/smart-mirror-kiosk.log`.

## Check on the device (F-02 AC1 and edge cases)

- Cold power-on with a stopwatch: the mirror is full screen with no cursor within **60 s**.
- Pull the power while running, power on again: no "restore pages" prompt.
- Boot with Wi-Fi off: the mirror shows "Offline · retrying every minute"; turn Wi-Fi on and the note goes away within a minute.
- `pkill -f chromium`: the browser is back within a few seconds.
