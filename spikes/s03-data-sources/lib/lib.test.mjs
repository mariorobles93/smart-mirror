// Run: node --test "spikes/s03-data-sources/**/*.test.mjs"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  classify,
  feedUrl,
  isConsentOrBlockUrl,
  meetsAc1,
  newestPubDate,
  parseItems,
  signature,
  summarise,
} from './rss.mjs';
import {
  DAILY_QUOTA,
  minRefreshMin,
  refreshesPerDay,
  scenarios,
  searchUnits,
  uploadsPlaylistUnits,
  withinBudget,
} from './youtube-quota.mjs';
import {
  alertsFromOneCall,
  callsPerDay,
  compareDaily,
  dailyFromForecast,
  dailyFromOneCall,
  localDate,
} from './openweather.mjs';

const RSS = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/"><channel>
<generator>NFE/5.0</generator><title>Top stories - Google News</title><link>https://news.google.com/</link>
<language>en-GB</language><lastBuildDate>Sun, 06 Dec 2026 18:00:00 GMT</lastBuildDate>
<item><title>Story A - Paper</title><link>https://news.google.com/rss/articles/a</link>
<guid isPermaLink="false">a</guid><pubDate>Sun, 06 Dec 2026 17:00:00 GMT</pubDate>
<description>&lt;ol&gt;&lt;li&gt;&lt;a href="x"&gt;A&lt;/a&gt;&lt;/li&gt;&lt;/ol&gt;</description>
<source url="https://paper.example">Paper</source></item>
<item><title><![CDATA[Story B & co]]></title><link>https://news.google.com/rss/articles/b</link>
<guid isPermaLink="false">b</guid><pubDate>Sun, 06 Dec 2026 17:30:00 GMT</pubDate>
<description>b</description><source url="https://other.example">Other</source></item>
</channel></rss>`;

test('feedUrl builds top, topic and search URLs for a locale', () => {
  const top = 'https://news.google.com/rss?hl=en-GB&gl=GB&ceid=GB%3Aen';
  assert.equal(feedUrl({ lang: 'en-GB', country: 'gb' }), top);
  assert.equal(
    feedUrl({ lang: 'es-419', country: 'MX', topic: 'technology' }),
    'https://news.google.com/rss/headlines/section/topic/TECHNOLOGY?hl=es-419&gl=MX&ceid=MX%3Aes',
  );
  assert.match(feedUrl({ lang: 'en', country: 'US', q: 'mirror' }), /\/rss\/search\?.*q=mirror/);
});

test('parseItems reads the fields NewsArticle needs and decodes CDATA', () => {
  const items = parseItems(RSS);
  assert.equal(items.length, 2);
  assert.deepEqual(items[0], {
    title: 'Story A - Paper',
    link: 'https://news.google.com/rss/articles/a',
    source: 'Paper',
    pubDate: 'Sun, 06 Dec 2026 17:00:00 GMT',
    guid: 'a',
  });
  assert.equal(items[1].title, 'Story B & co');
  assert.equal(newestPubDate(items), '2026-12-06T17:30:00.000Z');
  assert.equal(newestPubDate([]), undefined);
});

test('signature ignores content but catches structural changes', () => {
  const sig = signature(RSS);
  assert.equal(
    sig,
    'rss@2.0|generator,language,lastBuildDate,link,title|description,guid,link,pubDate,source,title',
  );
  assert.equal(signature(RSS.replace(/Story A/g, 'Other headline')), sig);
  const noSource = RSS.replace(/<source[^>]*>[^<]*<\/source>/g, '');
  assert.notEqual(signature(noSource), sig);
  assert.equal(signature('<html><body>consent</body></html>').startsWith('none|'), true);
});

test('isConsentOrBlockUrl spots consent and unusual-traffic pages', () => {
  assert.equal(isConsentOrBlockUrl('https://consent.google.com/ml?continue=x'), true);
  assert.equal(isConsentOrBlockUrl('https://www.google.com/sorry/index?continue=x'), true);
  assert.equal(isConsentOrBlockUrl('https://news.google.com/rss?hl=en'), false);
  assert.equal(isConsentOrBlockUrl('not a url'), false);
});

test('classify covers every outcome', () => {
  const ok = { url: 'https://news.google.com/rss', status: 200 };
  const xml = 'application/xml; charset=utf-8';
  assert.equal(classify({ hops: [ok], contentType: xml, items: 30 }), 'ok');
  const hop = { url: 'https://news.google.com/rss?x', status: 302, location: ok.url };
  assert.equal(classify({ hops: [hop, ok], contentType: xml, items: 30 }), 'ok-redirected');
  const consentUrl = 'https://consent.google.com/ml';
  const toConsent = { url: ok.url, status: 302, location: consentUrl };
  const consentPage = { url: consentUrl, status: 200 };
  const html = 'text/html';
  assert.equal(classify({ hops: [toConsent, consentPage], contentType: html }), 'consent');
  assert.equal(classify({ hops: [{ ...ok, status: 429 }] }), 'rate-limited');
  assert.equal(classify({ hops: [{ ...ok, status: 503 }] }), 'blocked');
  assert.equal(classify({ hops: [{ ...ok, status: 500 }] }), 'http-error');
  assert.equal(classify({ hops: [{ ...ok, status: 301, location: '/a' }] }), 'http-error');
  assert.equal(classify({ hops: [ok], contentType: 'text/html', items: 0 }), 'not-rss');
  assert.equal(classify({ hops: [ok], contentType: xml, items: 0 }), 'empty');
  assert.equal(classify({ hops: [], error: 'TimeoutError' }), 'network-error');
});

function rec(at, extra = {}) {
  return {
    at,
    feed: 'top',
    url: 'https://news.google.com/rss',
    hops: [{ url: 'https://news.google.com/rss', status: 200 }],
    ms: 200,
    outcome: 'ok',
    items: 30,
    signature: 'S1',
    newestPubDate: new Date(Date.parse(at) - 20 * 60000).toISOString(),
    ...extra,
  };
}

test('summarise reports success rate, redirects, format changes and gaps', () => {
  const t0 = Date.parse('2026-12-01T00:00:00Z');
  const at = (i) => new Date(t0 + i * 15 * 60000).toISOString();
  const consentUrl = 'https://consent.google.com/ml';
  const records = [
    rec(at(0)),
    rec(at(1), {
      hops: [
        { url: 'https://news.google.com/rss', status: 302, location: consentUrl },
        { url: consentUrl, status: 200 },
      ],
      outcome: 'consent',
      items: undefined,
      signature: undefined,
    }),
    rec(at(2), { signature: 'S2', ms: 900 }),
    // at(3) and at(4) missed
    rec(at(5), { signature: 'S2' }),
  ];
  const s = summarise(records);
  assert.equal(s.polls, 4);
  assert.equal(s.successRate, 75);
  assert.deepEqual(s.outcomes, { ok: 3, consent: 1 });
  assert.equal(s.redirectedPolls, 1);
  assert.deepEqual(s.redirectTargets, { 'consent.google.com': 1 });
  assert.deepEqual(s.formatChanges, [{ at: at(2), from: 'S1', to: 'S2' }]);
  assert.equal(s.missedPolls, 2);
  assert.equal(s.latencyMs.max, 900);
  assert.equal(s.newestItemAgeMin.p50, 20);
  assert.equal(meetsAc1(s), false);
});

test('meetsAc1 needs 7 days of 15-minute polls', () => {
  const t0 = Date.parse('2026-12-01T00:00:00Z');
  const at = (i) => new Date(t0 + i * 15 * 60000).toISOString();
  const records = Array.from({ length: 7 * 96 + 1 }, (_, i) => rec(at(i)));
  const s = summarise(records);
  assert.equal(s.spanDays, 7);
  assert.equal(s.successRate, 100);
  assert.equal(meetsAc1(s), true);
});

test('youtube: uploads playlist strategy stays under 50% where search cannot', () => {
  assert.equal(refreshesPerDay({ refreshMin: 15 }), 96);
  assert.equal(refreshesPerDay({ refreshMin: 30, activeHours: 18 }), 36);
  assert.throws(() => refreshesPerDay({ refreshMin: 0 }));
  // 20 channels every 15 min: 1 (resolve) + 96 * (20 + ceil(100/50)) = 2113
  const plan = { channels: 20, refreshMin: 15 };
  assert.equal(uploadsPlaylistUnits(plan), 2113);
  assert.equal(withinBudget(uploadsPlaylistUnits(plan)), true);
  // Search: 96 * (2000 + 2) = 192192, far over the whole quota
  assert.equal(searchUnits(plan), 192192);
  assert.equal(withinBudget(searchUnits(plan)), false);
  assert.equal(uploadsPlaylistUnits({ ...plan, onDemandSearchesPerDay: 10 }), 3113);
  assert.equal(withinBudget(4999), true);
  assert.equal(withinBudget(DAILY_QUOTA / 2), false);
});

test('youtube: shortest refresh under budget', () => {
  // 50 channels: per refresh 50 + 5 = 55 units; 1 + n*55 < 5000 -> n <= 90 -> 16 min (90 refreshes)
  assert.equal(minRefreshMin(uploadsPlaylistUnits, { channels: 50 }), 16);
  // Search with 20 channels: 2002 units per refresh, at most 2 a day (4004) -> floor(1440/m) <= 2 -> 481 min
  assert.equal(minRefreshMin(searchUnits, { channels: 20 }), 481);
  assert.equal(minRefreshMin(searchUnits, { channels: 50 }), undefined);
});

test('youtube: scenario table used in decision 0004', () => {
  const pick = (c, m) => scenarios().find((r) => r.channels === c && r.refreshMin === m);
  const picked = [pick(10, 15), pick(20, 15), pick(20, 30), pick(50, 15), pick(50, 30)];
  picked.push(pick(50, 60));
  assert.deepEqual(
    picked.map((r) => [r.uploadsUnits, r.uploadsOk]),
    [
      [2057, true],
      [3113, true],
      [2057, true],
      [6281, false],
      [3641, true],
      [2321, true],
    ],
  );
  assert.deepEqual(
    [pick(10, 60).searchUnits, pick(20, 15).searchUnits, pick(50, 60).searchUnits],
    [25024, 193192, 121120],
  );
  const anySearchOk = scenarios().some((r) => r.searchOk);
  assert.equal(anySearchOk, false);
  const extra = { onDemandSearchesPerDay: 10 };
  assert.deepEqual(
    [10, 20, 50].map((channels) => minRefreshMin(uploadsPlaylistUnits, { channels, ...extra })),
    [4, 8, 20],
  );
  assert.deepEqual(
    [10, 20, 50].map((channels) => minRefreshMin(searchUnits, { channels, ...extra })),
    [361, 721, undefined],
  );
});

test('openweather: 3-hour buckets give daily high/low by local date', () => {
  // UTC+1, buckets every 3h starting 2026-12-06T00:00Z (01:00 local)
  const start = Date.parse('2026-12-06T00:00:00Z') / 1000;
  const list = Array.from({ length: 12 }, (_, i) => ({
    dt: start + i * 3 * 3600,
    main: { temp_min: i, temp_max: i + 0.5 },
  }));
  const days = dailyFromForecast({ city: { timezone: 3600 }, list });
  // Local 01:00..22:00 on the 6th = buckets 0..7; 7th = buckets 8..11
  assert.deepEqual(days, [
    { date: '2026-12-06', tempHigh: 7.5, tempLow: 0, buckets: 8, partial: false },
    { date: '2026-12-07', tempHigh: 11.5, tempLow: 8, buckets: 4, partial: true },
  ]);
  assert.equal(localDate(start, -3600), '2026-12-05');
});

test('openweather: compare with One Call and map alerts to CT-1', () => {
  const dt6 = Date.parse('2026-12-06T11:00:00Z') / 1000;
  const oc = {
    timezone_offset: 3600,
    daily: [
      { dt: dt6, temp: { min: -1, max: 9 } },
      { dt: dt6 + 86400, temp: { min: 7, max: 12 } },
    ],
    alerts: [
      { event: 'Wind warning', end: dt6 + 7200, tags: ['Wind', 'Moderate'] },
      { event: 'Fog', end: dt6 },
    ],
  };
  const daily = dailyFromOneCall(oc);
  assert.deepEqual(daily[0], { date: '2026-12-06', tempHigh: 9, tempLow: -1 });
  const cmp = compareDaily(
    [
      { date: '2026-12-06', tempHigh: 7.5, tempLow: 0, buckets: 8, partial: false },
      { date: '2026-12-07', tempHigh: 11.5, tempLow: 8, buckets: 4, partial: true },
    ],
    daily,
  );
  assert.deepEqual(cmp.rows, [{ date: '2026-12-06', highDiff: -1.5, lowDiff: 1 }]);
  assert.equal(cmp.meanAbsHighDiff, 1.5);
  assert.equal(cmp.maxAbsDiff, 1.5);
  assert.deepEqual(alertsFromOneCall(oc), [
    { event: 'Wind warning', severity: 'Moderate', endsAt: '2026-12-06T13:00:00.000Z' },
    { event: 'Fog', severity: 'unknown', endsAt: '2026-12-06T11:00:00.000Z' },
  ]);
  assert.deepEqual(alertsFromOneCall({}), []);
});

test('openweather: calls per day', () => {
  assert.equal(callsPerDay({ refreshMin: 10 }), 144);
  assert.equal(callsPerDay({ refreshMin: 15, endpointsPerRefresh: 2 }), 192);
});
