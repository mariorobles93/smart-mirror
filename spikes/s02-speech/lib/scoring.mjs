// S-02 scoring: pure functions shared by the browser page, the benchmark runner and the summary.
// Unit-tested in scoring.test.mjs. No packages.

/** Pass thresholds for the spike (AC2). */
export const THRESHOLDS = {
  /** Share of the 20 commands that must be recognised word for word (after normalising). */
  minAccuracy: 0.9,
  /** Engine time for one ~5 s command, at the 95th percentile. */
  maxLatencyMs: 2000,
};

const NUMBER_WORDS = {
  zero: '0',
  one: '1',
  two: '2',
  three: '3',
  four: '4',
  five: '5',
  six: '6',
  seven: '7',
  eight: '8',
  nine: '9',
  ten: '10',
  eleven: '11',
  twelve: '12',
  fifteen: '15',
  twenty: '20',
  thirty: '30',
  fifty: '50',
};

/**
 * Lower-case, drop punctuation, spell numbers as digits and collapse spaces,
 * so "Set volume to Thirty." and "set volume to 30" compare equal.
 * @param {string} text
 */
export function normalise(text) {
  return String(text ?? '')
    .toLowerCase()
    .replace(/%/g, ' percent')
    .replace(/[^\p{L}\p{N}\s']/gu, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => NUMBER_WORDS[/** @type {keyof typeof NUMBER_WORDS} */ (w)] ?? w)
    .join(' ');
}

/**
 * Word error rate: word-level edit distance divided by the reference length.
 * @param {string} reference
 * @param {string} hypothesis
 */
export function wordErrorRate(reference, hypothesis) {
  const ref = normalise(reference).split(' ').filter(Boolean);
  const hyp = normalise(hypothesis).split(' ').filter(Boolean);
  if (ref.length === 0) return hyp.length === 0 ? 0 : 1;
  let prev = Array.from({ length: hyp.length + 1 }, (_, j) => j);
  for (let i = 1; i <= ref.length; i++) {
    const cur = [i];
    for (let j = 1; j <= hyp.length; j++) {
      const cost = ref[i - 1] === hyp[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
    }
    prev = cur;
  }
  return Math.round((prev[hyp.length] / ref.length) * 1000) / 1000;
}

/**
 * Nearest-rank percentile; null for an empty list.
 * @param {number[]} values
 * @param {number} p 0-100
 */
export function percentile(values, p) {
  const sorted = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  const rank = Math.max(1, Math.ceil((p / 100) * sorted.length));
  return sorted[rank - 1];
}

/**
 * @typedef {{ expected: string, heard: string | null, latencyMs: number | null, audioMs?: number | null, error?: string | null }} Attempt
 * @typedef {{ attempts: number, exact: number, accuracy: number, meanWer: number | null,
 *   latencyP50Ms: number | null, latencyP95Ms: number | null, latencyMaxMs: number | null,
 *   errors: number, pass: boolean, reasons: string[] }} RunSummary
 */

/**
 * Summarise a 20-command run (browser SpeechRecognition or a local engine).
 * @param {Attempt[]} attempts
 * @returns {RunSummary}
 */
export function summariseRun(attempts) {
  const wers = attempts.map((a) => (a.heard == null ? 1 : wordErrorRate(a.expected, a.heard)));
  const exact = wers.filter((w) => w === 0).length;
  const latencies = attempts
    .map((a) => a.latencyMs)
    .filter((v) => typeof v === 'number' && Number.isFinite(v));
  const errors = attempts.filter((a) => a.error).length;
  const accuracy = attempts.length ? Math.round((exact / attempts.length) * 1000) / 1000 : 0;
  const p95 = percentile(/** @type {number[]} */ (latencies), 95);
  const reasons = [];
  if (attempts.length < 20) reasons.push(`only ${attempts.length} of 20 commands tried`);
  if (accuracy < THRESHOLDS.minAccuracy)
    reasons.push(`accuracy ${Math.round(accuracy * 100)} % < ${THRESHOLDS.minAccuracy * 100} %`);
  if (p95 == null) reasons.push('no latency measured');
  else if (p95 > THRESHOLDS.maxLatencyMs)
    reasons.push(`p95 latency ${p95} ms > ${THRESHOLDS.maxLatencyMs} ms`);
  return {
    attempts: attempts.length,
    exact,
    accuracy,
    meanWer: wers.length
      ? Math.round((wers.reduce((s, w) => s + w, 0) / wers.length) * 1000) / 1000
      : null,
    latencyP50Ms: percentile(/** @type {number[]} */ (latencies), 50),
    latencyP95Ms: p95,
    latencyMaxMs: latencies.length ? Math.max(.../** @type {number[]} */ (latencies)) : null,
    errors,
    pass: reasons.length === 0,
    reasons,
  };
}

/**
 * @typedef {{ name: string, lang: string, localService: boolean, default?: boolean, voiceURI?: string }} VoiceInfo
 */

/**
 * Voices usable for a BCP-47 language: exact match first, then same primary language;
 * on-device (localService) voices before network ones.
 * @param {VoiceInfo[]} voices
 * @param {string} lang e.g. "en-GB"
 */
export function voicesFor(voices, lang) {
  const want = lang.toLowerCase().replace('_', '-');
  const primary = want.split('-')[0];
  const score = (/** @type {VoiceInfo} */ v) => {
    const l = v.lang.toLowerCase().replace('_', '-');
    if (l === want) return 0;
    if (l.split('-')[0] === primary) return 1;
    return -1;
  };
  return voices
    .filter((v) => score(v) >= 0)
    .sort((a, b) => score(a) - score(b) || Number(b.localService) - Number(a.localService));
}

/**
 * Split a command template into argv, honouring double quotes, and substitute {wav}.
 * Shell-free so paths with spaces are safe.
 * @param {string} template e.g. 'whisper-cli -m "models/ggml base.bin" -nt -f {wav}'
 * @param {string} wav
 */
export function buildArgv(template, wav) {
  const tokens = template.match(/"[^"]*"|\S+/g) ?? [];
  return tokens.map((t) => t.replace(/^"(.*)"$/, '$1').replaceAll('{wav}', wav));
}

/**
 * Pull the transcript out of an engine's stdout: JSON `{ "text": … }` (whisper-server, Vosk),
 * otherwise the plain text with whisper-style timestamps and bracketed tags removed.
 * @param {string} stdout
 */
export function extractTranscript(stdout) {
  const trimmed = String(stdout ?? '').trim();
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (typeof parsed.text === 'string') return parsed.text.trim();
    } catch {
      // not JSON after all; fall through
    }
  }
  return trimmed
    .split(/\r?\n/)
    .map((l) => l.replace(/^\[[^\]]*-->[^\]]*\]\s*/, ''))
    .join(' ')
    .replace(/\[[^\]]*\]|\([^)]*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Duration of a PCM WAV file in ms, from its header; null if not a WAV.
 * @param {Uint8Array} bytes
 */
export function wavDurationMs(bytes) {
  if (bytes.length < 12) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (/** @type {number} */ o) => String.fromCharCode(...bytes.subarray(o, o + 4));
  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') return null;
  let byteRate = 0;
  let offset = 12;
  while (offset + 8 <= bytes.length) {
    const id = tag(offset);
    const size = view.getUint32(offset + 4, true);
    if (id === 'fmt ') byteRate = view.getUint32(offset + 16, true);
    if (id === 'data') return byteRate ? Math.round((size / byteRate) * 1000) : null;
    offset += 8 + size + (size % 2);
  }
  return null;
}

/**
 * Encode mono float samples as 16-bit PCM WAV.
 * @param {Float32Array} samples
 * @param {number} sampleRate
 */
export function encodeWav(samples, sampleRate) {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const str = (/** @type {number} */ o, /** @type {string} */ s) => {
    for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
  };
  str(0, 'RIFF');
  v.setUint32(4, 36 + samples.length * 2, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, 'data');
  v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Uint8Array(buf);
}

/**
 * Markdown table row for decision 0003.
 * @param {string} label
 * @param {RunSummary} s
 */
export function summaryRow(label, s) {
  const ms = (/** @type {number | null} */ v) => (v == null ? '-' : String(v));
  return `| ${label} | ${s.exact}/${s.attempts} | ${s.meanWer ?? '-'} | ${ms(s.latencyP50Ms)} | ${ms(s.latencyP95Ms)} | ${s.errors} | ${s.pass ? 'PASS' : 'FAIL: ' + s.reasons.join('; ')} |`;
}

export const SUMMARY_HEADER =
  '| Engine | Exact | Mean WER | p50 ms | p95 ms | Errors | Verdict |\n| --- | --- | --- | --- | --- | --- | --- |';
