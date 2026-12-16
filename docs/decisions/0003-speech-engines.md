# 0003: Speech engines (TTS voice source and STT engine)

- Status: **proposed** (awaiting device results)
- Date: 2026-12-06
- Story: S-02

## Context
C-05 (news read aloud, `TtsApi`) and V-02 (voice commands, `SpeechToText`) both depend on what the
kiosk browser can do on the chosen hardware (decision 0002). Known risks:
- **TTS**: Linux Chromium gets its voices from speech-dispatcher (often only eSpeak) plus Google
  network voices. Network voices need a connection and often stop after about 15 s of one utterance.
- **STT**: `webkitSpeechRecognition` sends audio to Google and only works in builds with Google API
  keys; many distro Chromium builds fail with `network` or `not-allowed`. It does not work offline.
- **Local STT**: Vosk (small, fast, lower accuracy) and whisper.cpp (better accuracy, heavier on CPU)
  run on-device but must manage under 2 s for a 5 s command (AC2).
- **Echo**: the mirror's speaker sits next to its microphone.

The test kit and method are in `spikes/s02-speech/README.md`. Raw evidence goes in
`spikes/s02-speech/results/`.

## Results

### TTS voices (AC1), language: _…_
| Device | Voices for language (on-device / network) | Best on-device voice | Short | Long, one utterance | Long, by sentence | Offline |
| --- | --- | --- | --- | --- | --- | --- |
| | | | | | | |

### STT, 20 commands (AC2)
_Paste the rows printed by `bench.mjs` and the browser summary from the saved JSON._

| Engine | Exact | Mean WER | p50 ms | p95 ms | Errors | Verdict |
| --- | --- | --- | --- | --- | --- | --- |
| Browser SpeechRecognition | | | | | | |
| Vosk small (one-shot CLI) | | | | | | |
| whisper.cpp tiny.en (warm) | | | | | | |
| whisper.cpp base.en (warm) | | | | | | |

### Edge cases
| Check | Result |
| --- | --- |
| SpeechRecognition present in the kiosk build (prefixed / missing) | |
| SpeechRecognition offline | |
| Echo test: transcribes its own TTS? | |
| CPU temperature and UI stutter during a Whisper run | |

## Decision
_To fill in after the results:_
- TTS voice source: **browser speechSynthesis with an on-device voice, sentence by sentence** if one
  exists for the language; otherwise a local engine (e.g. Piper) behind the proxy, played as audio.
- STT engine: **local engine behind the proxy** (fastest one that passes AC2), unless browser
  recognition passes and a cloud dependency with a privacy disclosure is acceptable.
- Echo: half duplex (V-02 pauses listening while TTS speaks) unless the echo test is clean.

## Consequences
- A local engine adds a proxy endpoint (audio in, text out) and a device install step for F-02.
- A cloud engine needs a privacy disclosure in settings and an offline fallback message.
- Update sizes of C-05 and V-02 if the choice changes them.
