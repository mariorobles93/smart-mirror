#!/usr/bin/env node
// Summarise a soak run:  node spikes/s01-kiosk/summarise.mjs pi5 [minipc ...]
// Reads results/<device>/samples.csv and heartbeats.jsonl, prints a markdown table and writes results/summary.md.
import { readFile, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCsv, detectEvents, summarise, verdict } from './lib/metrics.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const devices = process.argv.slice(2);
if (!devices.length) {
  console.error('usage: node summarise.mjs <device> [device ...]');
  process.exit(1);
}

const fmt = (s) => (s ? `${s.avg} avg / ${s.max} max` : 'n/a');
const lines = [
  '| Device | Hours | CPU % | Memory used MB | Chromium RSS MB | JS heap MB (first → last) | Heap growth MB/h | FPS min | Temp °C | Throttled | Restarts | Gaps | Page errors | Verdict |',
  '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
];
const details = [];
for (const device of devices) {
  const dir = join(here, 'results', device);
  const rows = parseCsv(await readFile(join(dir, 'samples.csv'), 'utf8'));
  const heartbeats = (await readFile(join(dir, 'heartbeats.jsonl'), 'utf8').catch(() => ''))
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l));
  const events = detectEvents(heartbeats);
  const s = summarise(rows, events);
  const v = verdict(s);
  lines.push(
    `| ${device} | ${s.hours} | ${fmt(s.cpuPct)} | ${fmt(s.memUsedMb)} | ${fmt(s.browserRssMb)} | ` +
      `${s.heapMb ? `${s.heapMb.first} → ${s.heapMb.last}` : 'n/a'} | ${s.heapGrowthMbPerHour ?? 'n/a'} | ${s.fps?.min ?? 'n/a'} | ` +
      `${fmt(s.tempC)} | ${s.throttled ? 'yes' : 'no'} | ${s.restarts} | ${s.gaps} | ${s.pageErrors} | ${v.pass ? 'PASS' : 'FAIL'} |`,
  );
  details.push(
    `### ${device}\n\n${s.start} → ${s.end}, ${s.samples} samples.\n\n` +
      (v.pass ? 'All soak thresholds met.' : v.reasons.map((r) => `- ${r}`).join('\n')) +
      (events.length
        ? `\n\nEvents:\n${events.map((e) => `- ${e.time} ${e.kind}: ${e.detail}`).join('\n')}`
        : ''),
  );
}
const md = `# S-01 soak summary\n\nGenerated ${new Date().toISOString()}.\n\n${lines.join('\n')}\n\n${details.join('\n\n')}\n`;
await writeFile(join(here, 'results', 'summary.md'), md);
console.log(md);
