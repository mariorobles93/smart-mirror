# 0004: Data sources and quota budget (Google News RSS, OpenWeather, YouTube)

- Status: **proposed**. AC3 (YouTube) is settled. AC1 needs a 7-day poll and AC2 needs an OpenWeather account, both still to do.
- Date: 2026-12-06
- Story: S-03

## Context
`/api/news` and `/api/weather` (CT-3) and `/api/videos` (C-08a) depend on three outside sources. Known risks:
- **Google News RSS** has no official API or SLA. Google can redirect server IPs to a consent page
  (`consent.google.com`, mainly EU), send them to the "unusual traffic" page (`/sorry`), or change the feed format.
  Item links are `news.google.com/rss/articles/...` redirects, not publisher URLs.
- **OpenWeather**: the free 2.5 forecast gives 5 days in 3-hour steps and no alerts. One Call 3.0 gives true
  daily min/max and government alerts. It needs the "One Call by Call" subscription, which asks for a card even
  inside the free daily allowance (1,000 calls a day at the time of writing; check the current pricing page).
- **YouTube Data API v3** has a default quota of 10,000 units a day. `search.list` costs 100 units; `channels.list`,
  `playlistItems.list` and `videos.list` cost 1 unit each.

The test kit and method are in `spikes/s03-data-sources/README.md`. Raw evidence goes in
`spikes/s03-data-sources/results/`.

## Results

### Google News RSS, 7 days at 15-minute intervals (AC1). Locale: _…_, host/IP type: _home line / VM_
_Paste the table printed by `analyse-rss.mjs`._

| Feed | Polls | Days | Missed | Success % | Redirected | Consent/blocked | Format changes | p95 ms | 7 days? |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| | | | | | | | | | |

Notes on redirects and format changes: _…_

### OpenWeather (AC2). Location: _…_
| Run | 2.5 status | One Call status | Mean abs high diff °C | Mean abs low diff °C | Max abs diff °C | Alerts returned |
| --- | --- | --- | --- | --- | --- | --- |
| | | | | | | |

Card on file needed for One Call: _yes / no_. Daily limit set in the OpenWeather account: _…_

### YouTube quota (AC3). Settled.
Assumptions: every followed channel is refreshed on each refresh, 24 h a day. Up to 5 new video ids per channel per
refresh are sent to `videos.list` for `durationSec`, which is a cold-cache worst case. 10 on-demand searches a day
(1,000 units) are reserved for voice "play … on YouTube". Output of `youtube-quota.mjs`, pinned by
`lib/lib.test.mjs`:

| Channels | Refresh | Uploads playlist: units (% of 10,000) | Search: units (% of 10,000) |
| --- | --- | --- | --- |
| 10 | 15 min | 2,057 (20.6%) | 97,096 (971%) over |
| 20 | 15 min | 3,113 (31.1%) | 193,192 (1,932%) over |
| 20 | 30 min | 2,057 (20.6%) | 97,096 (971%) over |
| 50 | 15 min | 6,281 (62.8%) over | 481,480 over |
| 50 | 30 min | 3,641 (36.4%) | 241,240 over |
| 50 | 60 min | 2,321 (23.2%) | 121,120 over |

Shortest refresh that stays under 5,000 units: uploads playlist 4 / 8 / 20 min for 10 / 20 / 50 channels.
Search needs 361 / 721 min for 10 / 20 channels and can't stay under for 50.

## Decision
**YouTube (AC3, final):**
- Use the uploads playlist (`channels.list` once a day for `contentDetails.relatedPlaylists.uploads`,
  then `playlistItems.list` per channel). Never use `search.list` for channel refreshes.
- Refresh every 30 min. Cap followed channels at 50 in settings. Worst case is 3,641 units (36%), under the 50% budget.
- Cache `durationSec` by video id so `videos.list` only sees new ids.
- The proxy keeps a daily unit counter (it resets at midnight Pacific time, like YouTube's quota). Above 4,500 units it
  stops scheduled refreshes and serves cached data with `stale: true` (`ApiResult`). Above 4,900 units it also
  refuses on-demand search with `RATE_LIMIT` (`ApiError`).

**OpenWeather (AC2, proposed until the comparison runs):**
- W-03 daily high/low and W-08 alerts: **One Call 3.0** as the main source for `/api/weather`. One call per
  refresh fills all of CT-1 `WeatherData` (current, hourly, daily min/max, alerts).
- Call cap: refresh every 15 min, cached per location in the proxy, about 96 calls a day. Set the **daily limit on
  the OpenWeather account to 500**, under the 1,000 free calls, so the card is never charged. The proxy also
  stops at 450 calls a day.
- Fallback: when the cap is reached or One Call returns 401/429, use the free 2.5 current + 5-day/3-hour forecast.
  Daily high/low then comes from the min/max of each local day's 3-hour steps (`dailyFromForecast`). `alerts` is
  left out; it is optional in CT-1. `stale` stays false because the data is fresh, just less precise.
- If the comparison shows the 3-hour high/low within about 1 °C of One Call, and alerts are not wanted, drop One
  Call. That removes the card requirement.

**Google News RSS (AC1, proposed until the poll runs):**
- Fetch from the proxy at most every 15 min per (locale, topic), and cache the results. Don't keep cookies.
  Send a fixed User-Agent.
- On a consent redirect, `/sorry` page, 429 or non-RSS body, serve the last good result with `stale: true`. Back
  off to 60 min, and log once per hour.
- If the 7-day success rate is under 95%, or any consent/block shows up from the target IP, plan a second
  source (publisher RSS feeds per country) before N-01 ships.

### Terms of use (to be confirmed by a human reading the current terms)
- Google News RSS: Google's terms apply. Use is personal and non-commercial, with headline, source and link
  back only. No full-text scraping. Don't strip the source. Fine for a single home mirror; not something to
  redistribute.
- OpenWeather: the free and One Call plans need attribution to OpenWeather. Data may be shown but not resold.
- YouTube API Services: show videos through the official embedded player (P-01 / C-08a), with YouTube branding.
  Don't keep API data longer than the policy allows without refreshing it. Raising the quota needs a compliance
  audit, so design to the default 10,000.

## Consequences
- `/api/weather` needs `OPENWEATHER_API_KEY` in the proxy environment (never in `src/`), plus a call counter.
- `/api/videos` needs `YOUTUBE_API_KEY` and a unit counter; F-05 settings cap channels at 50.
- `/api/news` must return `stale: true` from cache on upstream failure. Its tests should cover consent redirects
  and non-RSS bodies (`classify` in `spikes/s03-data-sources/lib/rss.mjs` can be ported to `server/routes`).
- No contract changes.
