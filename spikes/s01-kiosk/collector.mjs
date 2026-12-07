#!/usr/bin/env node
// S-01 collector: serves the test pages, receives page heartbeats and samples the device every minute.
// Node built-ins only. Run on the device under test:  node spikes/s01-kiosk/collector.mjs --device pi5
// Then open http://127.0.0.1:8090/ in kiosk Chromium on the same device.
import { createServer } from 'node:http';
import { readFile, appendFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { cpus, totalmem, freemem, platform } from 'node:os';
import { execFile } from 'node:child_process';
import { join, dirname, extname, normalize, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  cpuPercent,
  parseMeminfo,
  maxTempC,
  parseThrottled,
  sumRssMb,
  toCsvLine,
  CSV_COLUMNS,
} from './lib/metrics.mjs';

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
const port = Number(args.port ?? 8090);
const intervalMs = Number(args.interval ?? 60) * 1000;
const outDir = join(here, 'results', device);
const samplesFile = join(outDir, 'samples.csv');
const heartbeatsFile = join(outDir, 'heartbeats.jsonl');
const eventsFile = join(outDir, 'events.jsonl');

await mkdir(outDir, { recursive: true });
if (!existsSync(samplesFile)) await writeFile(samplesFile, CSV_COLUMNS.join(',') + '\n');

let lastHeartbeat = null;
let pendingLongTasks = 0;
let pendingErrors = 0;

// ---- device sampling ------------------------------------------------------
const run = (cmd, cmdArgs) =>
  new Promise((resolve) =>
    execFile(cmd, cmdArgs, { timeout: 5000 }, (err, stdout) => resolve(err ? null : stdout)),
  );

async function readMemory() {
  if (platform() === 'linux') {
    const parsed = parseMeminfo(await readFile('/proc/meminfo', 'utf8').catch(() => ''));
    if (parsed) return parsed;
  }
  return {
    totalMb: Math.round(totalmem() / 1048576),
    usedMb: Math.round((totalmem() - freemem()) / 1048576),
  };
}

async function readTemp() {
  if (platform() !== 'linux') return null;
  const base = '/sys/class/thermal';
  const zones = (await readdir(base).catch(() => [])).filter((z) => z.startsWith('thermal_zone'));
  const readings = await Promise.all(
    zones.map((z) => readFile(join(base, z, 'temp'), 'utf8').catch(() => '')),
  );
  return maxTempC(readings);
}

async function readBrowserRss() {
  if (platform() === 'win32') return null;
  // Every Chromium/Chrome process (renderers, GPU, browser) counts towards the footprint.
  const out = await run('ps', [
    '-C',
    'chromium,chromium-browser,chrome,google-chrome',
    '-o',
    'rss=',
  ]);
  return out ? sumRssMb(out) : null;
}

let cpuBefore = cpus();
async function sample() {
  const cpuAfter = cpus();
  const cpuPct = cpuPercent(cpuBefore, cpuAfter);
  cpuBefore = cpuAfter;
  const [mem, tempC, browserRssMb, throttledOut] = await Promise.all([
    readMemory(),
    readTemp(),
    readBrowserRss(),
    run('vcgencmd', ['get_throttled']),
  ]);
  const throttled = throttledOut ? parseThrottled(throttledOut) : null;
  const now = Date.now();
  const hb = lastHeartbeat;
  const row = {
    time: new Date(now).toISOString(),
    cpuPct,
    memUsedMb: mem.usedMb,
    memTotalMb: mem.totalMb,
    browserRssMb,
    tempC,
    throttledNow: throttled ? throttled.throttledNow || throttled.softTempLimitNow : '',
    throttledOccurred: throttled
      ? throttled.throttledOccurred || throttled.softTempLimitOccurred
      : '',
    session: hb?.session ?? '',
    heartbeatAgeSec: hb ? Math.round((now - hb.receivedAt) / 1000) : '',
    pageUptimeSec: hb?.uptimeSec ?? '',
    heapMb: hb?.heapMb ?? '',
    fps: hb?.fps ?? '',
    longTasks: pendingLongTasks,
    errors: pendingErrors,
  };
  pendingLongTasks = 0;
  pendingErrors = 0;
  await appendFile(samplesFile, toCsvLine(row) + '\n');
  if (hb && now - hb.receivedAt > 120_000) {
    await logEvent('gap', `no heartbeat for ${Math.round((now - hb.receivedAt) / 1000)} s`);
  }
  console.log(
    `${row.time}  cpu ${cpuPct ?? '-'}%  mem ${mem.usedMb}/${mem.totalMb} MB  chromium ${browserRssMb ?? '-'} MB  ` +
      `${tempC ?? '-'} °C  heap ${row.heapMb || '-'} MB  fps ${row.fps || '-'}`,
  );
}

async function logEvent(kind, detail) {
  const e = { time: new Date().toISOString(), kind, detail };
  console.warn(`EVENT ${e.kind}: ${e.detail}`);
  await appendFile(eventsFile, JSON.stringify(e) + '\n');
}

// ---- HTTP -------------------------------------------------------------------
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
};

async function readBody(req, limit = 1_000_000) {
  let size = 0;
  const chunks = [];
  for await (const c of req) {
    size += c.length;
    if (size > limit) throw new Error('body too large');
    chunks.push(c);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  try {
    if (req.method === 'POST' && url.pathname === '/heartbeat') {
      const hb = await readBody(req);
      if (lastHeartbeat && hb.session !== lastHeartbeat.session)
        await logEvent('restart', `session ${lastHeartbeat.session} -> ${hb.session}`);
      lastHeartbeat = { ...hb, receivedAt: Date.now() };
      pendingLongTasks += Number(hb.longTasks) || 0;
      pendingErrors += Number(hb.errors) || 0;
      if (Array.isArray(hb.errorMessages))
        for (const m of hb.errorMessages.slice(0, 5))
          await logEvent('page-error', String(m).slice(0, 300));
      await appendFile(
        heartbeatsFile,
        JSON.stringify({ time: new Date().toISOString(), ...hb, errorMessages: undefined }) + '\n',
      );
      res.writeHead(204).end();
      return;
    }
    if (req.method === 'POST' && url.pathname === '/results/media') {
      const result = await readBody(req);
      const file = join(outDir, `media-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
      await writeFile(file, JSON.stringify({ device, ...result }, null, 2) + '\n');
      console.log(`media results saved to ${file}`);
      res
        .writeHead(200, { 'content-type': 'application/json' })
        .end(JSON.stringify({ saved: `results/${device}/${basename(file)}` }));
      return;
    }
    if (req.method === 'GET' && url.pathname === '/info') {
      res
        .writeHead(200, { 'content-type': 'application/json' })
        .end(JSON.stringify({ device, intervalSec: intervalMs / 1000 }));
      return;
    }
    if (req.method === 'GET') {
      const rel =
        url.pathname === '/'
          ? 'index.html'
          : normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, '');
      if (rel.split(/[/\\]/).includes('..')) throw new Error('bad path');
      const body = await readFile(join(here, 'public', rel));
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

// Loopback only: the kiosk browser runs on the same device, and 127.0.0.1 is a secure context for EME and Spotify's redirect URI rules.
server.listen(port, '127.0.0.1', () => {
  console.log(
    `S-01 collector for "${device}" on http://127.0.0.1:${port}/  (sampling every ${intervalMs / 1000} s, writing ${outDir})`,
  );
});
setInterval(() => void sample().catch((e) => console.error('sample failed', e)), intervalMs);
