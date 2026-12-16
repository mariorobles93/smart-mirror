// Run: node --test "spikes/s02-speech/**/*.test.mjs"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  normalise,
  wordErrorRate,
  percentile,
  summariseRun,
  voicesFor,
  buildArgv,
  extractTranscript,
  wavDurationMs,
  encodeWav,
  summaryRow,
} from './scoring.mjs';

test('normalise ignores case, punctuation and number spelling', () => {
  assert.equal(normalise('Set volume to Thirty.'), 'set volume to 30');
  assert.equal(normalise('set   volume to 30%'), 'set volume to 30 percent');
  assert.equal(normalise("What's the weather?"), "what's the weather");
  assert.equal(normalise(''), '');
});

test('wordErrorRate counts substitutions, insertions and deletions', () => {
  assert.equal(wordErrorRate('turn on the lights', 'turn on the lights'), 0);
  assert.equal(wordErrorRate('turn on the lights', 'turn off the lights'), 0.25);
  assert.equal(wordErrorRate('turn on the lights', 'turn on lights'), 0.25);
  assert.equal(wordErrorRate('turn on the lights', 'please turn on the lights'), 0.25);
  assert.equal(wordErrorRate('pause', ''), 1);
  assert.equal(wordErrorRate('', ''), 0);
});

test('percentile uses nearest rank', () => {
  assert.equal(percentile([], 50), null);
  assert.equal(percentile([3, 1, 2], 50), 2);
  assert.equal(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 95), 10);
  assert.equal(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 90), 9);
});

const run = (
  /** @type {number} */ n,
  /** @type {Partial<import('./scoring.mjs').Attempt>} */ over = {},
) =>
  Array.from({ length: n }, (_, i) => ({
    expected: `command ${i}`,
    heard: `command ${i}`,
    latencyMs: 500 + i,
    error: null,
    ...over,
  }));

test('summariseRun passes 20 correct, fast attempts', () => {
  const s = summariseRun(run(20));
  assert.equal(s.exact, 20);
  assert.equal(s.accuracy, 1);
  assert.equal(s.meanWer, 0);
  assert.equal(s.latencyP95Ms, 518);
  assert.equal(s.latencyMaxMs, 519);
  assert.equal(s.pass, true);
  assert.deepEqual(s.reasons, []);
});

test('summariseRun fails on accuracy, latency and too few attempts', () => {
  const attempts = run(20);
  attempts[0].heard = 'something else';
  attempts[1].heard = null;
  attempts[1].error = 'network';
  attempts[2].heard = 'wrong';
  assert.match(summariseRun(attempts).reasons.join(), /accuracy 85 %/);
  assert.equal(summariseRun(attempts).errors, 1);
  assert.match(summariseRun(run(20, { latencyMs: 2500 })).reasons.join(), /p95 latency 2500 ms/);
  assert.match(summariseRun(run(5)).reasons.join(), /only 5 of 20/);
  assert.match(summariseRun(run(20, { latencyMs: null })).reasons.join(), /no latency/);
});

test('voicesFor prefers exact language, then on-device voices', () => {
  const voices = [
    { name: 'Google US English', lang: 'en-US', localService: false },
    { name: 'eSpeak en', lang: 'en', localService: true },
    { name: 'Google UK English', lang: 'en-GB', localService: false },
    { name: 'Piper GB', lang: 'en_GB', localService: true },
    { name: 'Deutsch', lang: 'de-DE', localService: true },
  ];
  assert.deepEqual(
    voicesFor(voices, 'en-GB').map((v) => v.name),
    ['Piper GB', 'Google UK English', 'eSpeak en', 'Google US English'],
  );
  assert.deepEqual(voicesFor(voices, 'fr-FR'), []);
});

test('buildArgv honours quotes and substitutes {wav}', () => {
  assert.deepEqual(buildArgv('whisper-cli -m "my models/base.bin" -nt -f {wav}', '/r/01.wav'), [
    'whisper-cli',
    '-m',
    'my models/base.bin',
    '-nt',
    '-f',
    '/r/01.wav',
  ]);
  assert.deepEqual(buildArgv('curl -F file=@{wav} http://x', 'a b.wav'), [
    'curl',
    '-F',
    'file=@a b.wav',
    'http://x',
  ]);
});

test('extractTranscript handles JSON, timestamps and tags', () => {
  assert.equal(extractTranscript('{"text":" Turn on the lights.\\n"}'), 'Turn on the lights.');
  assert.equal(
    extractTranscript('[00:00:00.000 --> 00:00:02.000]  Pause the music.\n'),
    'Pause the music.',
  );
  assert.equal(extractTranscript(' [BLANK_AUDIO] (wind) next song \n'), 'next song');
  assert.equal(extractTranscript('{not json'), '{not json');
});

test('encodeWav and wavDurationMs round-trip', () => {
  const wav = encodeWav(new Float32Array(16000 * 5), 16000);
  assert.equal(wav.length, 44 + 16000 * 5 * 2);
  assert.equal(wavDurationMs(wav), 5000);
  assert.equal(wavDurationMs(new Uint8Array(8)), null);
  assert.equal(wavDurationMs(new TextEncoder().encode('not a wave file at all')), null);
});

test('summaryRow renders a decision-table row', () => {
  const row = summaryRow('Whisper base.en', summariseRun(run(20)));
  assert.equal(row, '| Whisper base.en | 20/20 | 0 | 509 | 518 | 0 | PASS |');
});

test('the command list has 20 commands', async () => {
  const list = JSON.parse(
    await readFile(new URL('../public/commands.json', import.meta.url), 'utf8'),
  );
  assert.equal(list.length, 20);
  assert.ok(list.every((/** @type {unknown} */ c) => typeof c === 'string' && c.length > 0));
});
