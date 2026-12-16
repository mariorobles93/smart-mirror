#!/usr/bin/env bash
# Smart Mirror kiosk launcher (F-02). Started by the desktop session at login (see README.md).
#
# 1. Waits (bounded) for the app URL so the first paint is the mirror, not an error page.
# 2. Marks the Chromium profile as cleanly exited so no "restore pages?" bubble shows after a
#    power cut.
# 3. Hides the pointer (unclutter on X11; the mirror page itself also sets cursor: none).
# 4. Runs Chromium full screen in kiosk mode and relaunches it whenever it exits or crashes.
#
# Settings come from the environment or ~/.config/smart-mirror/kiosk.env (see kiosk.env.example).
# MIRROR_KIOSK_DRY_RUN=1 prints what would run, once, without launching anything (used by tests).
set -u

CONFIG_FILE="${MIRROR_KIOSK_CONFIG:-$HOME/.config/smart-mirror/kiosk.env}"
# shellcheck source=/dev/null
[ -f "$CONFIG_FILE" ] && . "$CONFIG_FILE"

MIRROR_URL="${MIRROR_URL:-http://127.0.0.1:3000/}"
MIRROR_WAIT_SECONDS="${MIRROR_WAIT_SECONDS:-40}"
MIRROR_RELAUNCH_DELAY="${MIRROR_RELAUNCH_DELAY:-3}"
MIRROR_PROFILE_DIR="${MIRROR_PROFILE_DIR:-$HOME/.config/smart-mirror/chromium}"
MIRROR_KIOSK_DRY_RUN="${MIRROR_KIOSK_DRY_RUN:-0}"

log() { echo "[mirror-kiosk] $*" >&2; }

find_browser() {
  if [ -n "${MIRROR_BROWSER:-}" ]; then
    echo "$MIRROR_BROWSER"
    return 0
  fi
  for candidate in chromium-browser chromium google-chrome-stable google-chrome; do
    if command -v "$candidate" >/dev/null 2>&1; then
      echo "$candidate"
      return 0
    fi
  done
  return 1
}

# Returns once the URL answers or the wait runs out. Chromium starts either way: if the app is
# not up yet, the in-app recovery cannot help, so the relaunch loop below covers that case.
wait_for_app() {
  local waited=0
  command -v curl >/dev/null 2>&1 || return 0
  while [ "$waited" -lt "$MIRROR_WAIT_SECONDS" ]; do
    if curl --silent --output /dev/null --max-time 2 "$MIRROR_URL"; then
      log "app is up after ${waited}s"
      return 0
    fi
    sleep 1
    waited=$((waited + 1))
  done
  log "app not reachable after ${MIRROR_WAIT_SECONDS}s; starting the browser anyway"
}

# After a power cut Chromium records exit_type "Crashed" and offers to restore the last session.
# Rewrite both flags in place (the file is one line of JSON) before every launch.
mark_clean_exit() {
  local prefs="$MIRROR_PROFILE_DIR/Default/Preferences"
  [ -f "$prefs" ] || return 0
  sed -i \
    -e 's/"exited_cleanly":[[:space:]]*false/"exited_cleanly":true/g' \
    -e 's/"exit_type":[[:space:]]*"[A-Za-z]*"/"exit_type":"Normal"/g' \
    "$prefs"
}

hide_cursor() {
  if [ -n "${DISPLAY:-}" ] && [ -z "${WAYLAND_DISPLAY:-}" ] && command -v unclutter >/dev/null 2>&1; then
    unclutter -idle 0 -root >/dev/null 2>&1 &
  fi
}

BROWSER_FLAGS=(
  --kiosk
  --start-fullscreen
  --noerrdialogs
  --disable-infobars
  --no-first-run
  --no-default-browser-check
  --hide-crash-restore-bubble
  --disable-session-crashed-bubble
  --disable-features=Translate,TranslateUI
  --disable-pinch
  --overscroll-history-navigation=0
  --password-store=basic
  --autoplay-policy=no-user-gesture-required
  --check-for-update-interval=31536000
  "--user-data-dir=$MIRROR_PROFILE_DIR"
)

main() {
  local browser
  if ! browser="$(find_browser)"; then
    log "no Chromium found; install chromium (Raspberry Pi OS / Debian) or set MIRROR_BROWSER"
    return 1
  fi

  if [ "$MIRROR_KIOSK_DRY_RUN" = "1" ]; then
    mark_clean_exit
    printf '%s' "$browser"
    printf ' %s' "${BROWSER_FLAGS[@]}" "$MIRROR_URL"
    printf '\n'
    return 0
  fi

  mkdir -p "$MIRROR_PROFILE_DIR"
  hide_cursor
  wait_for_app
  while true; do
    mark_clean_exit
    log "starting $browser at $MIRROR_URL"
    "$browser" "${BROWSER_FLAGS[@]}" "$MIRROR_URL"
    log "browser exited with status $?; relaunching in ${MIRROR_RELAUNCH_DELAY}s"
    sleep "$MIRROR_RELAUNCH_DELAY"
  done
}

main "$@"
