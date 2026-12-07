// Pure helpers for the Google News RSS poll (S-03 AC1). No I/O here; unit-tested.

/** @typedef {{ url: string, status: number, location?: string }} Hop */
/**
 * @typedef {object} PollRecord
 * @property {string} at ISO 8601 time the poll started
 * @property {string} feed feed key, e.g. "top" or "topic:TECHNOLOGY"
 * @property {string} url requested URL
 * @property {Hop[]} hops every response in the redirect chain, last one is final
 * @property {number} ms wall time for the whole chain
 * @property {string} outcome see classify()
 * @property {string} [contentType]
 * @property {number} [bytes]
 * @property {number} [items]
 * @property {string} [signature] structural fingerprint of the feed, see signature()
 * @property {string} [newestPubDate] ISO 8601
 * @property {string} [error]
 */

export const GOOGLE_NEWS_BASE = 'https://news.google.com/rss';

/**
 * Build a Google News RSS URL for a locale.
 * @param {{ lang: string, country: string, topic?: string, q?: string }} opts
 *   lang like "en-GB" or "en", country like "GB"
 */
export function feedUrl({ lang, country, topic, q }) {
  const hl = lang;
  const gl = country.toUpperCase();
  const ceid = `${gl}:${lang.split('-')[0]}`;
  const params = new URLSearchParams({ hl, gl, ceid });
  let path = GOOGLE_NEWS_BASE;
  if (topic) path += `/headlines/section/topic/${encodeURIComponent(topic.toUpperCase())}`;
  else if (q) {
    path += '/search';
    params.set('q', q);
  }
  return `${path}?${params.toString()}`;
}

/** True when a URL points at Google's consent or "unusual traffic" pages. */
export function isConsentOrBlockUrl(url) {
  try {
    const u = new URL(url);
    return (
      u.hostname.startsWith('consent.') ||
      u.pathname.startsWith('/sorry') ||
      u.hostname === 'ipv4.google.com' ||
      u.hostname === 'ipv6.google.com'
    );
  } catch {
    return false;
  }
}

/**
 * Classify a finished poll.
 * ok | ok-redirected | consent | blocked | rate-limited | http-error | not-rss | empty | network-error
 * @param {{ hops: Hop[], contentType?: string, items?: number, error?: string }} r
 */
export function classify(r) {
  if (r.error && r.hops.length === 0) return 'network-error';
  const consent = r.hops.some((h) => isConsentOrBlockUrl(h.url));
  const consentNext = r.hops.some((h) => isConsentOrBlockUrl(h.location ?? ''));
  if (consent || consentNext) return 'consent';
  const last = r.hops.at(-1);
  if (!last) return 'network-error';
  if (last.status === 429) return 'rate-limited';
  if (last.status === 403 || last.status === 503) return 'blocked';
  if (last.status >= 300 && last.status < 400) return 'http-error'; // too many redirects
  if (last.status !== 200) return 'http-error';
  const ct = (r.contentType ?? '').toLowerCase();
  if (!/xml|rss/.test(ct)) return 'not-rss';
  if (!r.items) return 'empty';
  return r.hops.length > 1 ? 'ok-redirected' : 'ok';
}

/** Names of the direct child elements of the first <tag>…</tag> block, in order, deduped. */
function childNames(xml, tag) {
  const m = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`).exec(xml);
  if (!m) return [];
  let body = m[1].replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, '');
  if (tag === 'channel') body = body.replace(/<item[\s>][\s\S]*<\/item>/g, '');
  const names = [];
  for (const t of body.matchAll(/<([A-Za-z][\w:.-]*)[\s/>]/g)) {
    if (!names.includes(t[1])) names.push(t[1]);
  }
  return names;
}

/** Element names nested directly inside <item>, ignoring nested markup inside descriptions. */
function itemChildNames(xml) {
  const m = /<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/.exec(xml);
  if (!m) return [];
  const body = m[1].replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, '');
  const names = [];
  let depth = 0;
  for (const t of body.matchAll(/<(\/?)([A-Za-z][\w:.-]*)[^>]*?(\/?)>/g)) {
    const [, close, name, selfClose] = t;
    if (close) {
      depth--;
      continue;
    }
    if (depth === 0 && !names.includes(name)) names.push(name);
    if (!selfClose) depth++;
  }
  return names;
}

/**
 * Structural fingerprint: root/version, channel fields, item fields.
 * A change between polls is a "format change" for AC1.
 */
export function signature(xml) {
  const root = /<(rss|feed|rdf:RDF)\b([^>]*)>/.exec(xml);
  const versionMatch = root ? /version="([^"]+)"/.exec(root[2]) : null;
  const rootName = root ? root[1] : 'none';
  const rootPart = versionMatch ? `${rootName}@${versionMatch[1]}` : rootName;
  return [
    rootPart,
    childNames(xml, 'channel').sort().join(','),
    itemChildNames(xml).sort().join(','),
  ].join('|');
}

function decodeEntities(s) {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .trim();
}

/**
 * Minimal item extraction, enough to count and check the fields NewsArticle (CT-1) needs.
 * @returns {{ title: string, link: string, source: string, pubDate: string, guid: string }[]}
 */
export function parseItems(xml) {
  const out = [];
  for (const m of xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/g)) {
    const body = m[1];
    const field = (name) => {
      const f = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`).exec(body);
      return f ? decodeEntities(f[1]) : '';
    };
    out.push({
      title: field('title'),
      link: field('link'),
      source: field('source'),
      pubDate: field('pubDate'),
      guid: field('guid'),
    });
  }
  return out;
}

/** Newest pubDate among items, as ISO 8601, or undefined. */
export function newestPubDate(items) {
  let best = NaN;
  for (const i of items) {
    const t = Date.parse(i.pubDate);
    if (!Number.isNaN(t) && !(t <= best)) best = t;
  }
  return Number.isNaN(best) ? undefined : new Date(best).toISOString();
}

/** Nearest-rank percentile, p in 0..100. */
export function percentile(values, p) {
  if (values.length === 0) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

const SUCCESS = new Set(['ok', 'ok-redirected']);

/**
 * Summarise a list of poll records for one feed.
 * @param {PollRecord[]} records
 * @param {{ intervalMin?: number }} [opts]
 */
export function summarise(records, { intervalMin = 15 } = {}) {
  const sorted = [...records].sort((a, b) => a.at.localeCompare(b.at));
  const outcomes = /** @type {Record<string, number>} */ ({});
  for (const r of sorted) outcomes[r.outcome] = (outcomes[r.outcome] ?? 0) + 1;
  const ok = sorted.filter((r) => SUCCESS.has(r.outcome));

  /** @type {{ at: string, from: string, to: string }[]} */
  const formatChanges = [];
  let prev;
  for (const r of ok) {
    if (!r.signature) continue;
    if (prev !== undefined && r.signature !== prev) {
      formatChanges.push({ at: r.at, from: prev, to: r.signature });
    }
    prev = r.signature;
  }

  const redirectTargets = /** @type {Record<string, number>} */ ({});
  for (const r of sorted) {
    for (const h of r.hops.slice(0, -1)) {
      if (!h.location) continue;
      let host;
      try {
        host = new URL(h.location, h.url).host;
      } catch {
        host = h.location;
      }
      redirectTargets[host] = (redirectTargets[host] ?? 0) + 1;
    }
  }

  // Gaps: missed polls (poller down, machine asleep). Expected count vs seen.
  let gaps = 0;
  for (let i = 1; i < sorted.length; i++) {
    const dt = (Date.parse(sorted[i].at) - Date.parse(sorted[i - 1].at)) / 60000;
    if (dt > intervalMin * 1.5) gaps += Math.round(dt / intervalMin) - 1;
  }

  // Freshness: how old the newest item was when polled.
  const lagMin = [];
  for (const r of ok) {
    if (r.newestPubDate) lagMin.push((Date.parse(r.at) - Date.parse(r.newestPubDate)) / 60000);
  }

  const first = sorted[0]?.at;
  const last = sorted.at(-1)?.at;
  const spanDays = first && last ? (Date.parse(last) - Date.parse(first)) / 86400000 : 0;
  const ms = sorted.map((r) => r.ms);
  const items = ok.map((r) => r.items ?? 0);

  return {
    polls: sorted.length,
    first,
    last,
    spanDays: Math.round(spanDays * 100) / 100,
    missedPolls: gaps,
    successRate: sorted.length ? Math.round((ok.length / sorted.length) * 10000) / 100 : 0,
    outcomes,
    redirectedPolls: sorted.filter((r) => r.hops.length > 1).length,
    redirectTargets,
    formatChanges,
    signatures: [...new Set(ok.map((r) => r.signature).filter(Boolean))],
    latencyMs: { p50: percentile(ms, 50), p95: percentile(ms, 95), max: percentile(ms, 100) },
    items: {
      min: items.length ? Math.min(...items) : undefined,
      max: items.length ? Math.max(...items) : undefined,
    },
    newestItemAgeMin: { p50: percentile(lagMin, 50), p95: percentile(lagMin, 95) },
  };
}

/** AC1 needs 7 days at 15-minute intervals. */
export function meetsAc1(summary) {
  return summary.spanDays >= 7 && summary.polls >= 7 * 96 * 0.95;
}
