# 0010: Rule-based intent parser

- Status: accepted
- Date: 2026-12-06
- Story: V-03a

## Decision
- **Rules, not a model.** Intents are recognised by hand-written keyword and pattern rules over normalised text, in plain TypeScript with no dependency and no network. The command set is small and fixed, the mirror must work offline, and rules are predictable and testable with text alone. Revisit (for example a small on-device classifier) if real transcripts show the rules missing common phrasings.
- **Normalisation first.** Lower case, contractions expanded, punctuation dropped, wake words ("hey mirror") and fillers ("uh", "could you", "please", "tell me", ...) removed. English only; other languages are out of scope and come out UNKNOWN or low-confidence.
- **Matchers.** Each intent is an `IntentMatcher` (normalised text to `VoiceIntent | null`). The parser runs them all and keeps the most confident. The weather matcher is built in; V-03b adds news and media matchers through the `INTENT_MATCHERS` token, with no change to the parser.
- **Confidence.** Weather: 0.9 for "weather"/"forecast" (+0.05 with a day or time); a condition word (rain, umbrella, cold, jacket, ...) 0.6, +0.2 as a question, +0.1 with a day or time; a vague phrase ("what is it like outside") 0.5 to 0.65. Words from other domains (play, news, lights, ...) take 0.3 off unless "weather"/"forecast" is said.
- **Thresholds.** Under 0.4 the result is UNKNOWN. From 0.4 to under 0.75, `needsConfirmation()` is true and the caller should confirm before acting ("Did you mean the weather?"). 0.75 and up acts at once.
- **Slots** (all strings, as `VoiceIntent.slots` requires): `day` (today, tomorrow, day-after-tomorrow, a weekday, weekend, week), `time` (now, morning, afternoon, evening, night, or HH:MM in 24 h), `aspect` (rain, snow, wind, storm, sky, temperature), `location` (title case, from "in ..." / "for ..."). Days are relative words, not dates: the weather feature resolves them against its own clock and time zone.

## Consequences
- The 25-phrase test set (`weather-phrases.ts`) currently scores 25/25, but it was written alongside the rules. Add phrasings from real use (V-02 transcripts) to keep the 90% bar honest.
