// S-02 speech test page. Throwaway spike code; see ../README.md.
import { BrowserSpeechToText, BrowserTts, recognitionConstructor } from './adapters.js';
import { summariseRun, voicesFor, wordErrorRate, encodeWav } from '../lib/scoring.mjs';

const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));
const params = new URLSearchParams(location.search);
const lang = params.get('lang') || navigator.language || 'en-GB';

/** Everything that goes into the saved JSON. */
const results = {
  time: new Date().toISOString(),
  lang,
  env: /** @type {Record<string, unknown>} */ ({}),
  tts: {
    voices: /** @type {unknown[]} */ ([]),
    matching: /** @type {unknown[]} */ ([]),
    tests: /** @type {unknown[]} */ ([]),
  },
  stt: {
    attempts: /** @type {import('../lib/scoring.mjs').Attempt[]} */ ([]),
    summary: /** @type {unknown} */ (null),
  },
  echo: /** @type {unknown[]} */ ([]),
  clips: /** @type {unknown[]} */ ([]),
  notes: '',
};

const commands = /** @type {string[]} */ (await (await fetch('commands.json')).json());
const esc = (/** @type {unknown} */ s) =>
  String(s).replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c,
  );

// ---- 1. environment ---------------------------------------------------------
const ua = navigator.userAgent;
results.env = {
  userAgent: ua,
  chromium: /Chrom(e|ium)\/([\d.]+)/.exec(ua)?.[2] ?? null,
  online: navigator.onLine,
  speechSynthesis: 'speechSynthesis' in window,
  speechRecognition: recognitionConstructor()
    ? Reflect.has(window, 'SpeechRecognition')
      ? 'unprefixed'
      : 'webkit'
    : 'missing',
  secureContext: window.isSecureContext,
};
$('env').innerHTML = Object.entries(results.env)
  .map(([k, v]) => `<div>${esc(k)}: <b>${esc(v)}</b></div>`)
  .join('');

// ---- 2. TTS -----------------------------------------------------------------
/** @returns {Promise<SpeechSynthesisVoice[]>} */
function loadVoices() {
  return new Promise((resolve) => {
    const now = speechSynthesis.getVoices();
    if (now.length) return resolve(now);
    const done = () => resolve(speechSynthesis.getVoices());
    speechSynthesis.addEventListener('voiceschanged', done, { once: true });
    setTimeout(done, 3000); // some builds never fire voiceschanged when there are none
  });
}
const allVoices = 'speechSynthesis' in window ? await loadVoices() : [];
const info = (/** @type {SpeechSynthesisVoice} */ v) => ({
  name: v.name,
  lang: v.lang,
  localService: v.localService,
  default: v.default,
  voiceURI: v.voiceURI,
});
results.tts.voices = allVoices.map(info);
const matching = voicesFor(allVoices.map(info), lang);
results.tts.matching = matching;
$('voices').innerHTML =
  `<p class="${matching.length ? 'pass' : 'fail'}">${matching.length} of ${allVoices.length} voices match <b>${esc(lang)}</b>` +
  ` (${matching.filter((v) => v.localService).length} on-device).</p>` +
  (matching.length
    ? `<table><tr><th>Name</th><th>Lang</th><th>On-device</th><th>Default</th></tr>${matching
        .map(
          (v) =>
            `<tr><td>${esc(v.name)}</td><td>${esc(v.lang)}</td><td>${v.localService ? 'yes' : 'no (network)'}</td><td>${v.default ? 'yes' : ''}</td></tr>`,
        )
        .join('')}</table>`
    : '<p>No voice for this language: record the alternative (e.g. Piper over the proxy, or speech-dispatcher voices) in decision 0003.</p>');
const select = /** @type {HTMLSelectElement} */ ($('voice'));
// Best matches first (in preference order), then every other voice.
const preferred = matching.map((m) => m.voiceURI);
const ordered = [
  ...preferred.map((uri) => allVoices.find((v) => v.voiceURI === uri)),
  ...allVoices.filter((v) => !preferred.includes(v.voiceURI)),
];
for (const v of ordered) {
  if (!v) continue;
  const o = document.createElement('option');
  o.value = v.voiceURI;
  o.textContent = `${v.name} (${v.lang})${v.localService ? '' : ' [network]'}`;
  select.append(o);
}
const tts = () => new BrowserTts(lang, allVoices.find((v) => v.voiceURI === select.value) ?? null);

const SHORT = 'Good morning. It is twelve degrees and cloudy, with rain expected after four.';
const LONG = [
  'Here is the morning news.',
  'The city council approved a new plan for the riverside park, with work due to start in the spring.',
  'Rail operators expect delays this weekend while engineers replace signals between the two main stations.',
  'Scientists reported that the summer was the warmest on record for the third year running.',
  'In sport, the home team won on penalties after a goalless draw that went to extra time.',
  'A local bakery has raised money for the hospital by selling one loaf for every hour it was open.',
  'The weather tomorrow will be dry and bright in the morning, turning windy later in the afternoon.',
  'Markets were mostly flat, with small gains for energy companies and small losses for retailers.',
  'The library will stay open late on Thursdays from next month, to help students during exams.',
  'That is all for now. Have a good day.',
];
/** Rough speaking time at about 2.7 words per second. */
const expectedMs = (/** @type {string} */ t) => Math.round((t.split(/\s+/).length / 2.7) * 1000);

/**
 * @param {string} kind
 * @param {string[]} parts
 */
async function ttsTest(kind, parts) {
  const engine = tts();
  const voice = select.selectedOptions[0]?.textContent ?? 'default';
  const text = parts.join(' ');
  const started = performance.now();
  /** @type {string | null} */
  let error = null;
  // Chromium's network voices are known to stop after ~15 s without firing onend; the watchdog catches that.
  const watchdog = new Promise((resolve) =>
    setTimeout(() => resolve('watchdog'), expectedMs(text) * 2 + 10_000),
  );
  const speaking = (async () => {
    for (const p of parts) await engine.speak(p);
    return 'ended';
  })().catch((/** @type {Error} */ e) => ((error = e.message), 'error'));
  const outcome = await Promise.race([speaking, watchdog]);
  engine.stop();
  const elapsedMs = Math.round(performance.now() - started);
  const record = {
    kind,
    voice,
    online: navigator.onLine,
    outcome,
    error,
    elapsedMs,
    expectedMs: expectedMs(text),
    completeAsHeard: /** @type {boolean | null} */ (null),
  };
  record.completeAsHeard = confirm(
    `${kind}: did you hear the whole text, to the last sentence? (${elapsedMs} ms)`,
  );
  results.tts.tests.push(record);
  $('tts-log').insertAdjacentHTML('beforeend', `<div>${esc(JSON.stringify(record))}</div>`);
}
$('tts-short').onclick = () => void ttsTest('short', [SHORT]);
$('tts-long').onclick = () => void ttsTest('long-single', [LONG.join(' ')]);
$('tts-chunked').onclick = () => void ttsTest('long-chunked', LONG);
$('tts-stop').onclick = () => speechSynthesis.cancel();

// ---- 3. browser STT ---------------------------------------------------------
let index = 0;
let busy = false;
function showPrompt() {
  $('prompt').textContent =
    index < commands.length ? `${index + 1}/20: "${commands[index]}"` : 'Done';
  const s = summariseRun(results.stt.attempts);
  results.stt.summary = s;
  $('stt-log').innerHTML =
    `<div class="${s.pass ? 'pass' : 'fail'}">${s.exact}/${s.attempts} exact, mean WER ${s.meanWer ?? '-'}, ` +
    `p50 ${s.latencyP50Ms ?? '-'} ms, p95 ${s.latencyP95Ms ?? '-'} ms, ${s.errors} errors` +
    `${s.pass ? ' PASS' : ` (${esc(s.reasons.join('; '))})`}</div>` +
    results.stt.attempts
      .map(
        (a, i) =>
          `<div class="muted">${i + 1}. "${esc(a.heard ?? a.error)}" ${a.latencyMs ?? '-'} ms</div>`,
      )
      .join('');
}
async function listenOnce() {
  if (busy || index >= commands.length) return;
  busy = true;
  $('prompt').textContent = `Speak now: "${commands[index]}"`;
  /** @type {import('./adapters.js').ListenTiming | null} */
  let timing = null;
  const stt = new BrowserSpeechToText(lang, (t) => (timing = t));
  /** @type {string | null} */
  let heard = null;
  /** @type {string | null} */
  let error = null;
  try {
    heard = await stt.listen({ timeoutMs: 10_000 });
  } catch (e) {
    error = /** @type {Error} */ (e).message;
  }
  const t = /** @type {import('./adapters.js').ListenTiming | null} */ (timing);
  results.stt.attempts.push({
    expected: commands[index],
    heard,
    latencyMs:
      t?.speechEndAt != null && t.resultAt != null
        ? Math.max(0, Math.round(t.resultAt - t.speechEndAt))
        : null,
    error,
  });
  index++;
  busy = false;
  showPrompt();
}
$('stt-listen').onclick = () => void listenOnce();
$('stt-skip').onclick = () => {
  if (index < commands.length)
    results.stt.attempts.push({
      expected: commands[index++],
      heard: null,
      latencyMs: null,
      error: 'skipped',
    });
  showPrompt();
};
$('stt-reset').onclick = () => {
  index = 0;
  results.stt.attempts = [];
  showPrompt();
};
document.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && !(e.target instanceof HTMLTextAreaElement)) {
    e.preventDefault();
    void listenOnce();
  }
});
showPrompt();

// ---- 4. echo ----------------------------------------------------------------
$('echo').onclick = async () => {
  const sentence = 'The weather today is sunny with a light breeze.';
  const stt = new BrowserSpeechToText(lang);
  const listening = stt
    .listen({ timeoutMs: 12_000 })
    .catch((/** @type {Error} */ e) => `error: ${e.message}`);
  await new Promise((r) => setTimeout(r, 400));
  await tts()
    .speak(sentence)
    .catch(() => undefined);
  const heard = await listening;
  const wer = heard.startsWith('error:') ? null : wordErrorRate(sentence, heard);
  const record = {
    voice: select.selectedOptions[0]?.textContent ?? 'default',
    heard,
    wer,
    picksUpOwnSpeech: !!heard && !heard.startsWith('error:'),
  };
  results.echo.push(record);
  $('echo-log').insertAdjacentHTML('beforeend', `<div>${esc(JSON.stringify(record))}</div>`);
};

// ---- 5. clips for local engines --------------------------------------------
let clip = 0;
/** @param {number} ms */
async function recordWav(ms) {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      channelCount: 1,
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
  });
  const ctx = new AudioContext({ sampleRate: 16000 });
  const source = ctx.createMediaStreamSource(stream);
  // ScriptProcessorNode is deprecated but needs no extra worklet file; fine for a spike.
  const proc = ctx.createScriptProcessor(4096, 1, 1);
  /** @type {Float32Array[]} */
  const chunks = [];
  proc.onaudioprocess = (e) => chunks.push(new Float32Array(e.inputBuffer.getChannelData(0)));
  source.connect(proc);
  proc.connect(ctx.destination);
  await new Promise((r) => setTimeout(r, ms));
  proc.disconnect();
  source.disconnect();
  stream.getTracks().forEach((t) => t.stop());
  await ctx.close();
  const total = chunks.reduce((n, c) => n + c.length, 0);
  const samples = new Float32Array(Math.min(total, (ctx.sampleRate * ms) / 1000));
  let at = 0;
  for (const c of chunks) {
    if (at >= samples.length) break;
    samples.set(c.subarray(0, samples.length - at), at);
    at += c.length;
  }
  return { wav: encodeWav(samples, ctx.sampleRate), sampleRate: ctx.sampleRate };
}
$('rec-next').onclick = async () => {
  if (clip >= commands.length) clip = 0;
  const n = clip + 1;
  $('rec-state').textContent = `clip ${n}: get ready…`;
  await new Promise((r) => setTimeout(r, 800));
  $('rec-state').textContent = `clip ${n}: speak now: "${commands[clip]}"`;
  try {
    const { wav, sampleRate } = await recordWav(5000);
    const res = await fetch(`clips/${n}`, { method: 'POST', body: wav });
    const body = await res.json();
    results.clips.push({ n, command: commands[clip], sampleRate, ...body });
    $('rec-state').textContent =
      `clip ${n} saved (${body.durationMs} ms). Next: "${commands[n] ?? 'done'}"`;
    clip++;
  } catch (e) {
    $('rec-state').textContent = `clip ${n} failed: ${/** @type {Error} */ (e).message}`;
  }
};

// ---- 6. save ----------------------------------------------------------------
$('save').onclick = async () => {
  results.notes = /** @type {HTMLTextAreaElement} */ ($('notes')).value;
  results.env.onlineAtSave = navigator.onLine;
  const res = await fetch('results/speech', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(results),
  });
  $('save-state').textContent = res.ok
    ? `saved to ${(await res.json()).saved}`
    : `failed: ${await res.text()}`;
};
