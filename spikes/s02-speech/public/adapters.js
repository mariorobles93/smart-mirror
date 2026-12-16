// Throwaway CT-2 speech adapters used as the S-02 test target.
// Type-checked against contracts/services.ts:  npx tsc -p spikes/s02-speech/tsconfig.json
// Not production code: C-05 builds the real TtsApi and V-02 the real SpeechToText.

/** @typedef {import('../../../contracts/services').SpeechToText} SpeechToText */
/** @typedef {import('../../../contracts/services').TtsApi} TtsApi */

/** The browser's recognition constructor, prefixed or not; null when the build has none. */
export function recognitionConstructor() {
  const ctor =
    Reflect.get(window, 'SpeechRecognition') ?? Reflect.get(window, 'webkitSpeechRecognition');
  return typeof ctor === 'function' ? /** @type {SpikeRecognitionConstructor} */ (ctor) : null;
}

/**
 * @typedef {{ audioStartAt: number | null, speechEndAt: number | null, resultAt: number | null,
 *   confidence: number | null }} ListenTiming
 */

/**
 * SpeechToText (CT-2) over the browser's Web Speech recognition.
 * `onTiming` reports when audio started, speech ended and the final result arrived, for latency.
 * @implements {SpeechToText}
 */
export class BrowserSpeechToText {
  /**
   * @param {string} lang BCP-47 language
   * @param {(t: ListenTiming) => void} [onTiming]
   */
  constructor(lang, onTiming) {
    this.lang = lang;
    this.onTiming = onTiming;
  }

  /** @param {{ timeoutMs?: number }} [opts] */
  listen(opts) {
    const Ctor = recognitionConstructor();
    if (!Ctor) return Promise.reject(new Error('SpeechRecognition not available in this build'));
    const rec = new Ctor();
    rec.lang = this.lang;
    rec.continuous = false;
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    /** @type {ListenTiming} */
    const timing = { audioStartAt: null, speechEndAt: null, resultAt: null, confidence: null };
    return new Promise((resolve, reject) => {
      let transcript = '';
      let failed = '';
      const timer = setTimeout(() => {
        failed = 'timeout';
        rec.abort();
      }, opts?.timeoutMs ?? 8000);
      rec.onaudiostart = () => (timing.audioStartAt = performance.now());
      rec.onspeechend = () => (timing.speechEndAt = performance.now());
      rec.onresult = (e) => {
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const r = e.results[i];
          if (r.isFinal) {
            transcript += r[0].transcript;
            timing.confidence = r[0].confidence;
            timing.resultAt = performance.now();
          }
        }
      };
      rec.onerror = (e) => (failed = e.error || 'error');
      rec.onend = () => {
        clearTimeout(timer);
        this.onTiming?.(timing);
        if (failed && failed !== 'no-speech') reject(new Error(failed));
        else resolve(transcript.trim());
      };
      rec.start();
    });
  }
}

/**
 * The speechSynthesis part of TtsApi (CT-2): speak, pause, resume, stop.
 * Article reading and the signals come with C-05.
 * @implements {Pick<TtsApi, 'speak' | 'pause' | 'resume' | 'stop'>}
 */
export class BrowserTts {
  /**
   * @param {string} lang
   * @param {SpeechSynthesisVoice | null} voice
   */
  constructor(lang, voice) {
    this.lang = lang;
    this.voice = voice;
  }

  /** Resolves when the utterance ends; rejects on a synthesis error. @param {string} text */
  speak(text) {
    return new Promise((resolve, reject) => {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = this.lang;
      if (this.voice) u.voice = this.voice;
      u.onend = () => resolve();
      u.onerror = (e) =>
        e.error === 'interrupted' || e.error === 'canceled'
          ? resolve()
          : reject(new Error(e.error));
      speechSynthesis.speak(u);
    });
  }

  pause() {
    speechSynthesis.pause();
  }

  resume() {
    speechSynthesis.resume();
  }

  stop() {
    speechSynthesis.cancel();
  }
}
