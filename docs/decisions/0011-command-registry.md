# 0011: Command registry

- Status: accepted
- Date: 2026-12-07
- Story: V-04

## Decision
- **One handler per command.** `CommandRegistryService` (implements `CommandRegistry`, CT-2) maps each `CommandName` to one handler. Registering a command that already has a handler throws, unless `{ replace: true }` is passed. Two features silently fighting over a command is a bug we want to see.
- **Unregistering.** `register` returns an unregister function (assignable to the contract's `void`). It only removes the handler if it is still the registered one, so a stale cleanup cannot remove a replacement. `registerCommand(cmd, handler)` does this for components and services: called in an injection context, it unregisters on `DestroyRef.onDestroy`.
- **`dispatch` never rejects.** No handler gives `{ ok: false, message: 'not-supported' }`; a thrown or rejected handler (sync throws included) gives `message: 'error'`; a handler that has not settled after 8 s (`COMMAND_TIMEOUT_MS`) gives `message: 'timeout'`. Each carries a friendly `spoken` sentence for V-08 to say, and the details go to the `lastFailure` signal rather than the console. A timed-out handler is not cancelled; its late result is ignored.
- **Intents to commands (additive, not in the contract).** `dispatchIntent(intent)` looks the intent up in `INTENT_COMMANDS` and dispatches with the intent's slots as args: `GET_WEATHER` to `weather.show`, `READ_NEWS` to `news.read`. `MEDIA_CONTROL` and `HOME_CONTROL` need the slots to pick a command and are added by V-03b / V-03c; until then they, and `UNKNOWN`, are "not supported".

## Consequences
- Features register with `registerCommand` in their constructor; the remote channel (C-02c) and voice both go through `dispatch`, so a command behaves the same from either.
- Confirmation of low-confidence intents (`needsConfirmation`, decision 0010) stays with the voice flow, before `dispatchIntent` is called.
