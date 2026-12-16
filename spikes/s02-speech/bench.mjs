#!/usr/bin/env node
// S-02 local STT benchmark (AC2). Runs an on-device engine over the 20 recorded command clips,
// times each call and scores the transcript against the command list. Node built-ins only;
// the engines themselves are installed on the device, not in this repo (see README).
//
//   node spikes/s02-speech/bench.mjs --device pi5 --engine whisper-base \
//     --cmd "curl -s -F file=@{wav} -F response_format=json http://127.0.0.1:8080/inference"
//
// {wav} is replaced by each clip's path. Use a warm server (whisper-server, Vosk server) to measure
// steady-state latency; a one-shot CLI also counts model loading and is reported as such.
import { execFile } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildArgv,
  extractTranscript,
  summariseRun,
  summaryRow,
  wavDurationMs,
  SUMMARY_HEADER,
} from './lib/scoring.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const args = Object.fromEntries(
  process.argv
    .slice(2)
    .reduce(
      (acc, a, i, all) => (a.startsWith('--') ? [...acc, [a.slice(2), all[i + 1]]] : acc),
      [],
    ),
);
if (!args.device || !args.engine || !args.cmd) {
  console.error('usage: bench.mjs --device <name> --engine <label> --cmd "<command with {wav}>"');
  process.exit(2);
}
const device = args.device.replace(/[^\w.-]/g, '_');
const engine = args.engine.replace(/[^\w.-]/g, '_');
const clipsDir = join(here, 'results', device, 'clips');
const commands = JSON.parse(await readFile(join(here, 'public', 'commands.json'), 'utf8'));

const runOnce = (argv) =>
  new Promise((resolve) => {
    const started = performance.now();
    execFile(argv[0], argv.slice(1), { timeout: 60_000, maxBuffer: 4_000_000 }, (err, stdout) =>
      resolve({
        ms: Math.round(performance.now() - started),
        stdout: String(stdout ?? ''),
        error: err ? err.message.split('\n')[0] : null,
      }),
    );
  });

// One untimed warm-up so a server's first-request model load does not skew clip 1.
const first = join(clipsDir, '01.wav');
if (existsSync(first)) await runOnce(buildArgv(args.cmd, first));

const attempts = [];
for (let i = 0; i < commands.length; i++) {
  const wav = join(clipsDir, `${String(i + 1).padStart(2, '0')}.wav`);
  if (!existsSync(wav)) {
    attempts.push({ expected: commands[i], heard: null, latencyMs: null, error: 'clip missing' });
    continue;
  }
  const audioMs = wavDurationMs(await readFile(wav));
  const r = await runOnce(buildArgv(args.cmd, wav));
  const heard = r.error ? null : extractTranscript(r.stdout);
  attempts.push({ expected: commands[i], heard, latencyMs: r.ms, audioMs, error: r.error });
  console.log(
    `${String(i + 1).padStart(2)}  ${r.ms} ms  (${audioMs ?? '?'} ms audio)  "${heard ?? r.error}"`,
  );
}

const summary = summariseRun(attempts);
const out = join(here, 'results', device, `bench-${engine}.json`);
await writeFile(
  out,
  JSON.stringify(
    { device, engine, cmd: args.cmd, time: new Date().toISOString(), summary, attempts },
    null,
    2,
  ) + '\n',
);
console.log(`\n${SUMMARY_HEADER}\n${summaryRow(`${engine} (${device})`, summary)}\n\nsaved ${out}`);
