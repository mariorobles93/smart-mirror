# 0004: Data sources and quota budget (Google News RSS, OpenWeather, YouTube)

- Status: **proposed**. AC2 (OpenWeather, free plan only) and AC3 (YouTube) are settled. AC1 still needs a 7-day poll.
- Date: 2026-12-06
- Story: S-03

## Context
`/api/news` and `/api/weather` (CT-3) and `/api/videos` (C-08a) depend on three outside sources. Known risks:
- **Google News RSS** has no official API or SLA. Google can redirect server IPs to a consent page
  (`consent.google.com`, mainly EU), send them to the "unusual traffic" page (`/sorry`), or change the feed format.
  Item links are `news.google.com/rss/articles/...` redirects, not publisher URLs.
- **OpenWeather**: the free plan has 2.5 current weather and a 5-day forecast in 3-hour steps. It has no daily
  min/max and no government alerts. One Call 3.0 has both, but it needs a paid "One Call by Call" subscription
  with a card on file. The product owner ruled that out on 2026-12-06: **free OpenWeather API only, no paid plans.**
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

### OpenWeather (AC2). Settled, free plan only
No comparison with One Call is needed, because One Call is out of scope. The daily high/low logic
(`dailyFromForecast`) and the call budget (`callsPerDay`) are pinned by `lib/lib.test.mjs`.
`check-weather.mjs` is an optional live check with a free key.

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

**OpenWeather (AC2, final): free plan only.**
- Endpoints: `GET /data/2.5/weather` (current) and `GET /data/2.5/forecast` (5 days, 3-hour steps), both with
  `lat`, `lon` and `units`. Never call One Call 3.0 or any other paid OpenWeather product. Don't create a
  subscription and don't put a card on file.
- One refresh is 2 calls, fetched together. Refresh every 15 min, cached per location in the proxy, so about 192
  calls a day (~5,800 a month). That's far inside the free limits (60 calls a minute, 1,000,000 a month at the time of
  writing). The proxy also refuses upstream calls above 1,000 a day, which guards against a refresh loop. When
  it refuses, or when OpenWeather returns 429, it serves the cache with `stale: true`. A free key has no
  billing, so going over the limit gives a 429 and never a charge.
- W-02 hourly: the 3-hour steps, used as they come.
- W-03 daily high/low: group the 3-hour steps by local date (`city.timezone`). High is the max of `temp_max`, low is
  the min of `temp_min`, and rain chance is the max `pop`. Up to 5 days. The last day is usually partial.
- W-08 alerts: the free plan has no official alerts. W-08 now derives **forecast-based severe-weather notices**
  from the 3-hour steps (condition codes and wind/temperature thresholds) and maps them to CT-1 `WeatherAlert`.
  The banner labels them as forecast-based, not official warnings. No other alerts provider is added.
- No contract change: `WeatherData.alerts` is already optional in CT-1.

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
- OpenWeather: the free plan needs attribution to OpenWeather (CC BY-SA data). Data may be shown but not resold.
- YouTube API Services: show videos through the official embedded player (P-01 / C-08a), with YouTube branding.
  Don't keep API data longer than the policy allows without refreshing it. Raising the quota needs a compliance
  audit, so design to the default 10,000.

## Consequences
- `/api/weather` needs a free `OPENWEATHER_API_KEY` in the proxy environment (never in `src/`), plus a daily call
  counter. No billing setup is needed.
- `/api/videos` needs `YOUTUBE_API_KEY` and a unit counter; F-05 settings cap channels at 50.
- `/api/news` must return `stale: true` from cache on upstream failure. Its tests should cover consent redirects
  and non-RSS bodies (`classify` in `spikes/s03-data-sources/lib/rss.mjs` can be ported to `server/routes`).
- No contract changes.
