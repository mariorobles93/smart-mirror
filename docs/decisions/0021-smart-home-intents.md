# 0021: Smart home intents

- Status: accepted
- Date: 2026-12-07
- Story: V-03c

## Decision
- **A rule matcher like 0010 and 0020.** `homeMatcher` gives HOME_CONTROL with slots `action` (on, off, toggle, brightness, scene, lock, unlock), `device`, `room`, `domain`, `brightness`, `scene`, `needs` and `confirm`. `provideVoiceIntents()` registers news, media and home together through `INTENT_MATCHERS` (the token takes one list, so one provider supplies all of them).
- **Devices are named, not resolved.** `device` is the canonical room followed by the device word as spoken ("lounge lamps" becomes "living room lamps"; plurals kept). Picking the entity is left to the smart home feature, which knows the real devices; the parser stays offline and pure. Room aliases (lounge, sitting room, loo, hall, study, porch, ...) map to a fixed list of canonical rooms.
- **Brightness** is a 0..100 string from "30 percent", "75%", "half" or "full"; with no number "dim" is `down` and "brighten" is `up`.
- **Pronouns ask.** "Turn it off" with no device gives `needs: 'device'` at 0.6, so `needsConfirmation` is true and `intentToCommand` returns null: the voice flow asks which device. To make this possible, the media matcher no longer treats "turn it off" as stop; "turn it up/down" stays volume.
- **Locks are always confirmed.** Lock and unlock carry `confirm: 'required'` and confidence 0.7 (under the act-at-once bar), so they never run without a confirmation, whatever the wording. Unlock maps only to `home.unlock.request`, which itself needs the PIN step (CT-4 `home.unlock.confirm`).
- **Mapping to CT-4.** on/off and brightness are `home.set` (with `state` or `brightness`), toggle is `home.toggle`, scenes are `home.scene { scene }`, lock is `home.lock`.
- **Out of scope:** thermostat set-points ("set the heating to 21") are not parsed; "turn on the heating" is.

## Consequences
- The 25-phrase set (`home-phrases.ts`) was written alongside the rules; add real transcripts as they come.
