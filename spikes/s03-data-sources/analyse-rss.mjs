#!/usr/bin/env node
// S-03 AC1: summarise the poll log per feed.
//   node spikes/s03-data-sources/analyse-rss.mjs [resultsDir] [--json]
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { meetsAc1, summarise } from './lib/rss.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const positional = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const dir = positional[0] ?? join(here, 'results');
const asJson = process.argv.includes('--json');

const files = (await readdir(dir)).filter((f) => /^rss-.*\.jsonl$/.test(f));
/** @type {Map<string, import('./lib/rss.mjs').PollRecord[]>} */
const byFeed = new Map();
let bad = 0;
for (const f of files) {
  for (const line of (await readFile(join(dir, f), 'utf8')).split('\n')) {
    if (!line.trim()) continue;
    try {
      const rec = JSON.parse(line);
      const list = byFeed.get(rec.feed) ?? [];
      list.push(rec);
      byFeed.set(rec.feed, list);
    } catch {
      bad++;
    }
  }
}

const report = Object.fromEntries(
  [...byFeed].map(([feed, recs]) => {
    const s = summarise(recs);
    return [feed, { ...s, meetsAc1: meetsAc1(s) }];
  }),
);

await writeFile(join(dir, 'rss-summary.json'), JSON.stringify(report, null, 2) + '\n');
if (asJson) {
  console.log(JSON.stringify(report, null, 2));
} else {
  const head = ['Feed', 'Polls', 'Days', 'Missed', 'Success %', 'Redirected'];
  head.push('Consent/blocked', 'Format changes', 'p95 ms', '7 days?');
  const row = (cells) => console.log(`| ${cells.join(' | ')} |`);
  row(head);
  row(head.map(() => '---'));
  for (const [feed, s] of Object.entries(report)) {
    const o = s.outcomes;
    const blocked = (o.consent ?? 0) + (o.blocked ?? 0) + (o['rate-limited'] ?? 0);
    const cells = [feed, s.polls, s.spanDays, s.missedPolls, s.successRate, s.redirectedPolls];
    cells.push(blocked, s.formatChanges.length, s.latencyMs.p95, s.meetsAc1 ? 'yes' : 'no');
    row(cells);
  }
  if (bad) console.log(`\n${bad} unreadable line(s) skipped.`);
  console.log(`\nFull summary: ${join(dir, 'rss-summary.json')}`);
}
