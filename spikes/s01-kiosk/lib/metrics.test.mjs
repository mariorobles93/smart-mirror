// Run: node --test "spikes/s01-kiosk/**/*.test.mjs"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cpuPercent,
  parseMeminfo,
  maxTempC,
  parseThrottled,
  sumRssMb,
  detectEvents,
  summarise,
  verdict,
  toCsvLine,
  parseCsv,
  CSV_COLUMNS,
} from './metrics.mjs';

const cpu = (user, idle) => ({ times: { user, nice: 0, sys: 0, idle, irq: 0 } });

test('cpuPercent averages busy time over all cores', () => {
  assert.equal(cpuPercent([cpu(0, 0), cpu(0, 0)], [cpu(25, 75), cpu(75, 25)]), 50);
  assert.equal(cpuPercent([cpu(0, 0)], [cpu(0, 0)]), null);
});

test('parseMeminfo uses MemAvailable', () => {
  const text =
    'MemTotal:        8192000 kB\nMemFree:          100000 kB\nMemAvailable:    6144000 kB\n';
  assert.deepEqual(parseMeminfo(text), { totalMb: 8000, usedMb: 2000 });
  assert.equal(parseMeminfo('garbage'), null);
});

test('maxTempC takes the hottest zone in millidegrees', () => {
  assert.equal(maxTempC(['45000\n', '61234', '', 'x']), 61.2);
  assert.equal(maxTempC([]), null);
});

test('parseThrottled decodes Raspberry Pi flags', () => {
  const t = parseThrottled('throttled=0x50005');
  assert.equal(t.underVoltageNow, true);
  assert.equal(t.throttledNow, true);
  assert.equal(t.underVoltageOccurred, true);
  assert.equal(t.throttledOccurred, true);
  assert.equal(t.softTempLimitOccurred, false);
  assert.equal(parseThrottled('throttled=0x0').throttledOccurred, false);
  assert.equal(parseThrottled('command not found'), null);
});

test('sumRssMb adds up Chromium processes', () => {
  assert.equal(sumRssMb(' 102400\n 51200\n\n'), 150);
  assert.equal(sumRssMb(''), null);
});

test('detectEvents finds restarts and heartbeat gaps', () => {
  const hb = [
    { time: '2026-01-01T00:00:00Z', session: 'a' },
    { time: '2026-01-01T00:00:10Z', session: 'a' },
    { time: '2026-01-01T00:05:10Z', session: 'b' },
  ];
  const events = detectEvents(hb);
  assert.deepEqual(
    events.map((e) => e.kind),
    ['gap', 'restart'],
  );
});

test('summarise and verdict over a clean 24 h run pass', () => {
  const rows = Array.from({ length: 25 }, (_, h) => ({
    time: new Date(Date.UTC(2026, 0, 1, h)).toISOString(),
    cpuPct: '12',
    memUsedMb: '900',
    browserRssMb: '400',
    tempC: '55',
    throttledOccurred: 'false',
    heapMb: String(20 + h * 0.1),
    fps: '58',
    errors: '0',
  }));
  const s = summarise(rows, []);
  assert.equal(s.hours, 24);
  assert.equal(s.cpuPct.avg, 12);
  assert.equal(s.heapGrowthMbPerHour, 0.1);
  assert.deepEqual(verdict(s), { pass: true, reasons: [] });
});

test('verdict fails a short, hot, leaking run with a restart', () => {
  const rows = [
    {
      time: '2026-01-01T00:00:00Z',
      tempC: '70',
      heapMb: '20',
      throttledOccurred: 'true',
      fps: '60',
    },
    {
      time: '2026-01-01T02:00:00Z',
      tempC: '84',
      heapMb: '40',
      throttledOccurred: 'true',
      fps: '12',
    },
  ];
  const v = verdict(summarise(rows, [{ kind: 'restart' }]));
  assert.equal(v.pass, false);
  assert.equal(v.reasons.length, 6);
});

test('CSV round-trips and strips separators', () => {
  const line = toCsvLine({ time: 't', cpuPct: 5, session: 'a,b', errors: null });
  const rows = parseCsv(`${CSV_COLUMNS.join(',')}\n${line}\n`);
  assert.equal(rows[0].session, 'a b');
  assert.equal(rows[0].cpuPct, '5');
  assert.equal(rows[0].errors, '');
});
