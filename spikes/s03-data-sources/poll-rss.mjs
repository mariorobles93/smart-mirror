#!/usr/bin/env node
// S-03 AC1: poll Google News RSS every 15 minutes and log each result as one JSON line.
// Run it on the machine that will host the proxy (same public IP), for at least 7 days.
//
//   node spikes/s03-data-sources/poll-rss.mjs --lang en-GB --country GB [--topics WORLD,TECHNOLOGY]
//        [--interval 15] [--once] [--out spikes/s03-data-sources/results]
//
// Node built-ins only. Redirects are followed by hand so every hop is recorded.
import { appendFile, mkdir } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { classify, feedUrl, newestPubDate, parseItems, signature } from './lib/rss.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const { values: args } = parseArgs({
  options: {
    lang: { type: 'string', default: 'en-GB' },
    country: { type: 'string', default: 'GB' },
    topics: { type: 'string', default: 'WORLD,TECHNOLOGY' },
    interval: { type: 'string', default: '15' },
    once: { type: 'boolean', default: false },
    out: { type: 'string', default: join(here, 'results') },
  },
});

const MAX_HOPS = 5;
const TIMEOUT_MS = 20000;
// Like a browser so the result matches what a plain server fetch would get. No cookies are kept,
// which is what the proxy will do too.
const HEADERS = {
  'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) SmartMirrorSpike/0.1',
  accept: 'application/rss+xml, application/xml;q=0.9, */*;q=0.5',
  'accept-language': args.lang,
};

const feeds = [
  { key: 'top', url: feedUrl({ lang: args.lang, country: args.country }) },
  ...args.topics
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean)
    .map((topic) => ({
      key: `topic:${topic}`,
      url: feedUrl({ lang: args.lang, country: args.country, topic }),
    })),
];

async function pollOne(feed) {
  const at = new Date().toISOString();
  const start = performance.now();
  /** @type {import('./lib/rss.mjs').Hop[]} */
  const hops = [];
  const rec = { at, feed: feed.key, url: feed.url, hops };
  let url = feed.url;
  try {
    for (let i = 0; i <= MAX_HOPS; i++) {
      const res = await fetch(url, {
        headers: HEADERS,
        redirect: 'manual',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const location = res.headers.get('location') ?? undefined;
      hops.push({ url, status: res.status, ...(location ? { location } : {}) });
      if (res.status >= 300 && res.status < 400 && location) {
        await res.body?.cancel();
        url = new URL(location, url).toString();
        continue;
      }
      const body = await res.text();
      Object.assign(rec, {
        contentType: res.headers.get('content-type') ?? '',
        bytes: Buffer.byteLength(body),
      });
      if (res.status === 200) {
        const items = parseItems(body);
        const missing = items.filter((it) => !it.title || !it.link || !it.pubDate).length;
        Object.assign(rec, {
          items: items.length,
          itemsMissingFields: missing,
          signature: signature(body),
          newestPubDate: newestPubDate(items),
        });
      }
      break;
    }
  } catch (err) {
    rec.error = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
  }
  rec.ms = Math.round(performance.now() - start);
  rec.outcome = classify(rec);
  return rec;
}

async function round() {
  await mkdir(args.out, { recursive: true });
  const day = new Date().toISOString().slice(0, 10);
  const file = join(args.out, `rss-${args.country}-${day}.jsonl`);
  for (const feed of feeds) {
    const rec = await pollOne(feed);
    await appendFile(file, JSON.stringify(rec) + '\n');
    console.log(`${rec.at} ${rec.feed.padEnd(20)} ${rec.outcome.padEnd(14)} ${rec.ms} ms`);
  }
}

await round();
if (!args.once) {
  const every = Number(args.interval) * 60000;
  if (!(every > 0)) throw new Error(`bad --interval ${args.interval}`);
  setInterval(() => {
    round().catch((e) => console.error(e));
  }, every);
}
