#!/usr/bin/env node
// S-02 server: serves the speech test page and stores its results and recorded command clips.
// Node built-ins only. Run on the device under test:  node spikes/s02-speech/server.mjs --device pi5
// Then open http://127.0.0.1:8091/ in the kiosk Chromium build on the same device.
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join, dirname, extname, normalize, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { wavDurationMs } from './lib/scoring.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const args = Object.fromEntries(
  process.argv
    .slice(2)
    .reduce(
      (acc, a, i, all) => (a.startsWith('--') ? [...acc, [a.slice(2), all[i + 1]]] : acc),
      [],
    ),
);
const device = (args.device ?? 'unnamed').replace(/[^\w.-]/g, '_');
const port = Number(args.port ?? 8091);
const outDir = join(here, 'results', device);
const clipsDir = join(outDir, 'clips');
await mkdir(clipsDir, { recursive: true });

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
};

async function readBody(req, limit) {
  let size = 0;
  const chunks = [];
  for await (const c of req) {
    size += c.length;
    if (size > limit) throw new Error('body too large');
    chunks.push(c);
  }
  return Buffer.concat(chunks);
}

const json = (res, status, body) =>
  res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  try {
    if (req.method === 'POST' && url.pathname === '/results/speech') {
      const result = JSON.parse((await readBody(req, 2_000_000)).toString('utf8') || '{}');
      const file = join(outDir, `browser-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
      await writeFile(file, JSON.stringify({ device, ...result }, null, 2) + '\n');
      console.log(`browser results saved to ${file}`);
      return json(res, 200, { saved: `results/${device}/${basename(file)}` });
    }
    const clip = /^\/clips\/(\d{1,2})$/.exec(url.pathname);
    if (req.method === 'POST' && clip) {
      const bytes = await readBody(req, 5_000_000);
      const ms = wavDurationMs(bytes);
      if (ms == null) throw new Error('not a WAV file');
      const name = `${clip[1].padStart(2, '0')}.wav`;
      await writeFile(join(clipsDir, name), bytes);
      console.log(`clip ${name} saved (${ms} ms)`);
      return json(res, 200, { saved: `results/${device}/clips/${name}`, durationMs: ms });
    }
    if (req.method === 'GET' && url.pathname === '/info') return json(res, 200, { device });
    if (req.method === 'GET') {
      // public/ plus the shared scoring module, nothing else.
      const requested = normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, '');
      if (requested.split(/[/\\]/).includes('..')) throw new Error('bad path');
      const rel =
        url.pathname === '/'
          ? 'public/speech.html'
          : url.pathname === '/lib/scoring.mjs'
            ? 'lib/scoring.mjs'
            : join('public', requested);
      const body = await readFile(join(here, rel));
      res
        .writeHead(200, {
          'content-type': types[extname(rel)] ?? 'application/octet-stream',
          'cache-control': 'no-store',
        })
        .end(body);
      return;
    }
    res.writeHead(405).end();
  } catch (err) {
    res.writeHead(err && err.code === 'ENOENT' ? 404 : 400).end(String(err && err.message));
  }
});

// Loopback only: 127.0.0.1 is a secure context, which getUserMedia and SpeechRecognition need.
server.listen(port, '127.0.0.1', () => {
  console.log(
    `S-02 speech server for "${device}" on http://127.0.0.1:${port}/  (writing ${outDir})`,
  );
});
