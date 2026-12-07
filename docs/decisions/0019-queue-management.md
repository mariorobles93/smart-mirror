# 0019: Queue management

- Status: accepted
- Date: 2026-12-07
- Story: P-04

## Decision
- **Commands.** `QueueCommandsService` registers `media.enqueue` (`{ track, playNext? }`), `queue.remove` (`{ index }` or `{ id }`, plus `confirm`) and `queue.clear` (CT-4). `track` must be a full `MediaTrack` (CT-1); anything else answers `bad-args`. Reorder (`move`), `shuffle` and `setRepeat` have no CT-4 command, so they are service methods for the UI only, like podcast speed in 0018.
- **The queue holds upcoming tracks only.** "Play next" puts the track at the head of the queue, which is right after the current track.
- **Removing the playing track** through `queue.remove` needs `confirm: true`; without it the command answers `confirm-required` with a spoken question. Once confirmed, `removeFromQueue(id)` skips to the next track, or stops when nothing follows. A removed track is not recycled by repeat all.
- **Duplicates are allowed.** `removeFromQueue(id)` (CT-2) removes every queued copy; `{ index }` removes exactly one entry.
- **Clear turns repeat off**, so the current track finishes and nothing follows, whatever the repeat mode was.
- **Repeat** is `off | all | one`. `one` restarts the track when it ends (an explicit `next()` still moves on). `all` appends the track being left to the end of the queue, so the queue cycles; a single track with `all` loops.
- **Shuffle is one-shot**: it reorders the upcoming tracks once (Fisher-Yates, random source injectable through `QUEUE_RANDOM`). It is not a sticky mode, so later additions keep their order.
- **Very large queues** are capped at `MAX_QUEUE_LENGTH` (1000). `enqueue` returns false past the cap and the command answers `queue-full`. `enqueue` returning a boolean is compatible with CT-2's `void`.
- **Mixed media types** need nothing special: each track picks its provider and the speed rule from 0018 still applies per track.

## Consequences
- If the phone or voice needs shuffle, repeat or reorder, CT-4 needs new command names (additive, CT-6).
