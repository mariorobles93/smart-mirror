// Minimal Web Speech recognition typings for the S-02 spike. Chromium ships it prefixed
// (webkitSpeechRecognition) and lib.dom does not describe it, so the spike reads the
// constructor with Reflect.get and types it with these. Only the members the spike uses.

interface SpikeRecognitionAlternative {
  readonly transcript: string;
  readonly confidence: number;
}
interface SpikeRecognitionResult {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: SpikeRecognitionAlternative;
}
interface SpikeRecognitionEvent extends Event {
  readonly resultIndex: number;
  readonly results: { readonly length: number; [index: number]: SpikeRecognitionResult };
}
interface SpikeRecognitionErrorEvent extends Event {
  readonly error: string;
  readonly message: string;
}
interface SpikeRecognition extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: SpikeRecognitionEvent) => void) | null;
  onerror: ((e: SpikeRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  onspeechend: (() => void) | null;
  onaudiostart: (() => void) | null;
}
type SpikeRecognitionConstructor = new () => SpikeRecognition;
