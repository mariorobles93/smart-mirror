# S-03 data source feasibility spike: test kit

Throwaway harness for [S-03](../../docs/backlog/stories/S-03.md). It gathers the evidence for
[decision 0004](../../docs/decisions/0004-data-sources-and-quota.md). Node built-ins only; no packages added.

| File | What it does |
| --- | --- |
| `poll-rss.mjs` | Polls Google News RSS (top stories + topics) for one locale every 15 min. Follows redirects by hand and logs every hop, status, latency, item count and a structural signature to `results/rss-<country>-<date>.jsonl`. |
| `analyse-rss.mjs` | Summarises the log per feed: success rate, missed polls, redirects and where they went, consent/blocked/rate-limited counts, format changes, latency, freshness. Writes `results/rss-summary.json` and prints a Markdown table. |
| `compare-weather.mjs` | Calls OpenWeather 2.5 5-day/3-hour and One Call 3.0 for one location, derives daily high/low from both, compares them and maps One Call alerts to CT-1 `WeatherAlert`. Writes `results/weather-<date>.json`. Key from `OPENWEATHER_API_KEY` only. |
| `youtube-quota.mjs` | Prints the YouTube quota scenario table (uploads playlist vs search). |
| `lib/*.mjs` | Pure logic for all of the above, unit-tested in `lib/lib.test.mjs`. |

Checks:

```
node --test "spikes/s03-data-sources/**/*.test.mjs"
```

## 1. Google News RSS, 7 days (AC1)

Run on the machine that will host the proxy, or at least on the same network and public IP.
Consent redirects and blocking depend on the IP. A cloud VM gets different treatment from a home line.

```
node spikes/s03-data-sources/poll-rss.mjs --lang en-GB --country GB --topics WORLD,TECHNOLOGY,BUSINESS
```

Set `--lang` and `--country` to the target locale (`AppSettings.newsLanguage` / `newsCountry`).
Keep it running for at least 7 days, for example with `systemd-run --user`, `pm2` or a Windows scheduled task
at log-on. Stop the machine from sleeping. Then:

```
node spikes/s03-data-sources/analyse-rss.mjs
```

The `7 days?` column must say `yes` for every feed. Copy the table into decision 0004. Look at the `formatChanges`
and `redirectTargets` entries in `rss-summary.json` and note anything odd. Commit `rss-summary.json`. The raw
`.jsonl` files are ignored by git.

## 2. OpenWeather (AC2)

1. Create an OpenWeather account and an API key. The 2.5 forecast works on the free plan.
2. One Call 3.0 needs the "One Call by Call" subscription. It asks for a card even though the first 1,000 calls a
   day are free. **Before** running anything, set the daily call limit on the
   OpenWeather billing page to the cap chosen in decision 0004.
3. Run it for the mirror's location a few times over a couple of days, including one day with an active alert if you can:

```
OPENWEATHER_API_KEY=... node spikes/s03-data-sources/compare-weather.mjs --lat 51.5072 --lon -0.1276
```

Fill in the AC2 table in decision 0004 from `comparison` in the results. Mean absolute high/low difference in °C, and
whether alerts came through.

## 3. YouTube quota (AC3)

```
node spikes/s03-data-sources/youtube-quota.mjs
```

This is arithmetic only and is already in decision 0004. Re-run it if the planned refresh rates change.
