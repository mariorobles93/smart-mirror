# 0020: News and media intents

- Status: accepted
- Date: 2026-12-07
- Story: V-03b

## Decision
- **Two more rule matchers** in the style of 0010: `newsMatcher` (READ_NEWS, slots `action` read/next/previous/stop and `topic`) and `mediaMatcher` (MEDIA_CONTROL, slots `action` play/pause/stop/next/previous/volume, `target` podcast/music/video, `show`, `query`, `level`, `delta`, `context`). `provideNewsMediaIntents()` adds them through `INTENT_MATCHERS`; the parser itself is unchanged.
- **Context-aware words.** A phrase that names no domain ("stop", "pause", "skip", "go back") gets `context: 'active'`. `intentToCommand(intent, active)` sends it to the news reader when the news is the active content, otherwise to the player. A phrase that names the media ("pause the music") always goes to the player. Who is active is the caller's input, so the parser stays pure; the voice flow supplies it from `TtsApi.state` and `PlayerApi.isPlaying`.
- **Mapping to CT-4.** READ_NEWS read/next/previous/stop map to `news.read/next/previous/stop`. CT-4 has no `media.stop` or news pause, so "stop" on media is `media.pause` (queue and position kept) and "pause" during news is `news.stop`. Remaining slots pass through as command args.
- **Volume numbers.** "volume 7" is 7 out of 10, "volume 40" or "40 percent" is a percentage; both become `level` 0..1. "Louder"/"quieter" are `delta` ±0.1.
- **Show names** are slots as spoken (`show` for podcasts, `query` otherwise). `matchShowName(spoken, known)` matches them against known titles with a letter-distance score (at least 0.75, ignoring "the", "podcast", "show"); when the two best are within 0.05 it returns no title and both candidates so the voice flow can ask, instead of guessing between similar-sounding shows.
- **Wiring.** `CommandRegistryService.dispatchIntent` (core/commands) still maps only by intent name; using `intentToCommand` from the voice flow is left to the story that builds that flow, since core is outside this story's module.

## Consequences
- The 25-phrase set (`news-media-phrases.ts`) was written alongside the rules; add real transcripts as they come.
- Very short show names (five letters or fewer) tolerate only one misheard letter.
