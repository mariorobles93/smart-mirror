#!/usr/bin/env bash
# Installs the Smart Mirror kiosk for the current (auto-login) desktop user. No sudo needed.
# Re-run after updating the repo. See README.md for the one-off OS settings.
set -eu

here="$(cd "$(dirname "$0")" && pwd)"
share="$HOME/.local/share/smart-mirror"
config="$HOME/.config/smart-mirror"
autostart="$HOME/.config/autostart"

mkdir -p "$share" "$config" "$autostart" "$HOME/.cache"
install -m 0755 "$here/mirror-kiosk.sh" "$share/mirror-kiosk.sh"
install -m 0644 "$here/mirror-kiosk.desktop" "$autostart/mirror-kiosk.desktop"
if [ ! -f "$config/kiosk.env" ]; then
  install -m 0644 "$here/kiosk.env.example" "$config/kiosk.env"
fi

# Raspberry Pi OS (labwc) runs its own autostart file rather than every XDG entry.
labwc_autostart="$HOME/.config/labwc/autostart"
if [ -d "$HOME/.config/labwc" ] || command -v labwc >/dev/null 2>&1; then
  mkdir -p "$HOME/.config/labwc"
  touch "$labwc_autostart"
  if ! grep -q 'mirror-kiosk.sh' "$labwc_autostart"; then
    echo "\"$share/mirror-kiosk.sh\" >>\"$HOME/.cache/smart-mirror-kiosk.log\" 2>&1 &" >>"$labwc_autostart"
  fi
  # The XDG entry would start a second copy under labwc.
  echo "Hidden=true" >>"$autostart/mirror-kiosk.desktop"
fi

echo "Installed. Settings: $config/kiosk.env. Log: ~/.cache/smart-mirror-kiosk.log"
echo "Reboot to test; see README.md for autologin and screen-blanking settings."
