# S-02 speech engine spike: test kit

Throwaway harness for [S-02](../../docs/backlog/stories/S-02.md). It gathers the evidence for
[decision 0003](../../docs/decisions/0003-speech-engines.md). Node built-ins only; no packages added.
The local engines (Vosk, whisper.cpp) are installed on the device for the test, not in this repo.

| File | What it does |
| --- | --- |
| `server.mjs` | Serves the page on `127.0.0.1:8091`, saves results to `results/<device>/browser-*.json` and clips to `results/<device>/clips/NN.wav`. |
| `public/speech.html` | Environment check, TTS voice list for the configured language, short and long utterance tests, 20-command SpeechRecognition run, echo test, clip recorder. |
| `public/adapters.js` | Throwaway CT-2 adapters: `SpeechToText` over Web Speech recognition and the speak/pause/resume/stop part of `TtsApi`. Type-checked against `contracts/services.ts`. |
| `public/commands.json` | The 20 test commands (weather, news, media, smart home, system). |
| `bench.mjs` | Runs a local STT engine over the 20 clips, times each call and scores it. Writes `results/<device>/bench-<engine>.json`. |
| `lib/scoring.mjs` | Pure scoring (normalising, WER, percentiles, pass/fail, voice matching, WAV encode/parse), unit-tested. |

Checks:

```
node --test "spikes/s02-speech/**/*.test.mjs"
npx tsc -p spikes/s02-speech/tsconfig.json
```

Pass thresholds (`THRESHOLDS` in `lib/scoring.mjs`): at least 18 of 20 commands recognised word for
word after normalising, and p95 latency at most 2000 ms (browser: end of speech to final result;
local engine: wall time for one 5 s clip).

## Device

Run on the hardware chosen in S-01 ([decision 0002](../../docs/decisions/0002-kiosk-hardware-and-spotify.md)),
with the microphone and speaker that will sit in the frame, in the same kiosk Chromium build.
If S-01 has not picked yet, run on both candidates (`--device pi5`, `--device minipc`).

```
node spikes/s02-speech/server.mjs --device pi5
chromium --no-first-run --autoplay-policy=no-user-gesture-required "http://127.0.0.1:8091/?lang=en-GB"
```

Set `lang` to the language the mirror will be configured for.

## 1. TTS voices and long utterances (AC1)

Section 2 of the page lists every voice and the ones matching the language, marking on-device
voices and network ones. Then, for the best on-device voice and the best network voice:

1. **Speak short**, **Speak long (one utterance)** and **Speak long (sentence by sentence)**.
   Answer the prompt honestly: did you hear it to the end? Chromium's network voices often stop
   after about 15 s without an error; the chunked run shows whether splitting by sentence fixes it.
2. Repeat with the network unplugged (offline edge case). Network voices should fail; record what
   is left.
3. If no voice matches the language, install a speech-dispatcher voice (`espeak-ng`, or a Piper
   voice via `speech-dispatcher` module) and re-test, or note the alternative: Piper TTS run by the
   proxy and played as audio.

## 2. Browser SpeechRecognition, 20 commands (AC2)

Section 3: from about 2 m, press Space and say each command. Note in Notes whether the environment
showed `speechRecognition: missing` (many distro Chromium builds have no Google speech key, so
recognition fails with `network` or `not-allowed`). Repeat offline. Any audio sent this way goes
to Google: that is the privacy disclosure for cloud STT.

## 3. Echo (edge case)

Section 4 starts listening and plays a TTS sentence through the speaker. If it transcribes the
mirror's own voice, V-02 must stop listening while speaking (half duplex) or rely on echo
cancellation; record which.

## 4. Local engines (AC2)

Record all 20 clips (section 5), then benchmark at least Vosk and one Whisper size on the device.

**Vosk** (`pip install vosk`, small model such as `vosk-model-small-en-us-0.15`):

```
node spikes/s02-speech/bench.mjs --device pi5 --engine vosk-small \
  --cmd "vosk-transcriber -m /opt/models/vosk-model-small-en-us-0.15 -i {wav}"
```

This is a one-shot CLI, so each call includes model loading (pessimistic). Note it in the decision.

**whisper.cpp** (build `whisper-server`, models `tiny.en` and `base.en`), warm server:

```
whisper-server -m models/ggml-base.en.bin --port 8080 &
node spikes/s02-speech/bench.mjs --device pi5 --engine whisper-base.en \
  --cmd "curl -s -F file=@{wav} -F response_format=json http://127.0.0.1:8080/inference"
```

The runner does one untimed warm-up call first. Write down CPU temperature after the run and
whether the clock on the mirror page stuttered.

## 5. Decide (AC3)

Save the page results, copy the tables into decision 0003, pick the TTS voice source and the STT
engine, and commit `results/` (JSON only; the clips are your voice, keep them out of git, they are
ignored by `.gitignore`). Then set S-02 to `done`.
