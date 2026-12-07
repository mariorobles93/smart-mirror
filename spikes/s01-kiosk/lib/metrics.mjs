// Pure helpers for the S-01 soak test: parsing system readings and summarising a run.
// No I/O here so they can be unit-tested with `node --test "spikes/s01-kiosk/**/*.test.mjs"`.

/** CPU busy % between two os.cpus() snapshots (all cores). */
export function cpuPercent(before, after) {
  let idle = 0;
  let total = 0;
  for (let i = 0; i < Math.min(before.length, after.length); i++) {
    const a = before[i].times;
    const b = after[i].times;
    const t =
      b.user - a.user + (b.nice - a.nice) + (b.sys - a.sys) + (b.idle - a.idle) + (b.irq - a.irq);
    idle += b.idle - a.idle;
    total += t;
  }
  return total > 0 ? round1((100 * (total - idle)) / total) : null;
}

/** MemAvailable-based "used" MB from /proc/meminfo text. */
export function parseMeminfo(text) {
  const kb = (key) => {
    const m = new RegExp(`^${key}:\\s+(\\d+) kB`, 'm').exec(text);
    return m ? Number(m[1]) : null;
  };
  const total = kb('MemTotal');
  const available = kb('MemAvailable');
  if (total === null || available === null) return null;
  return { totalMb: round1(total / 1024), usedMb: round1((total - available) / 1024) };
}

/** Highest reading in °C from thermal_zone*\/temp contents (millidegrees). */
export function maxTempC(readings) {
  const values = readings
    .map((r) => Number(String(r).trim()))
    .filter((n) => Number.isFinite(n) && n > 0);
  return values.length ? round1(Math.max(...values) / 1000) : null;
}

/**
 * Decode `vcgencmd get_throttled` output (Raspberry Pi), e.g. "throttled=0x50005".
 * Bits 0-3 are "now", bits 16-19 "has occurred since boot".
 */
export function parseThrottled(text) {
  const m = /throttled=0x([0-9a-f]+)/i.exec(text);
  if (!m) return null;
  const v = parseInt(m[1], 16);
  return {
    raw: `0x${m[1]}`,
    underVoltageNow: Boolean(v & 0x1),
    throttledNow: Boolean(v & 0x4),
    softTempLimitNow: Boolean(v & 0x8),
    underVoltageOccurred: Boolean(v & 0x10000),
    throttledOccurred: Boolean(v & 0x40000),
    softTempLimitOccurred: Boolean(v & 0x80000),
  };
}

/** Sum of RSS (MB) from `ps -o rss=` output, one KB value per line. */
export function sumRssMb(psOutput) {
  const kb = psOutput
    .split(/\r?\n/)
    .map((l) => Number(l.trim()))
    .filter((n) => Number.isFinite(n) && n > 0);
  return kb.length ? round1(kb.reduce((a, b) => a + b, 0) / 1024) : null;
}

/**
 * Detect crash-like events from heartbeats, in arrival order.
 * A new session id means the page (or browser) restarted; a gap longer than gapMs means the page stopped reporting.
 */
export function detectEvents(heartbeats, gapMs = 120_000) {
  const events = [];
  for (let i = 1; i < heartbeats.length; i++) {
    const prev = heartbeats[i - 1];
    const cur = heartbeats[i];
    const gap = Date.parse(cur.time) - Date.parse(prev.time);
    if (gap > gapMs)
      events.push({
        time: cur.time,
        kind: 'gap',
        detail: `no heartbeat for ${Math.round(gap / 1000)} s`,
      });
    if (cur.session !== prev.session)
      events.push({
        time: cur.time,
        kind: 'restart',
        detail: `session ${prev.session} -> ${cur.session}`,
      });
  }
  return events;
}

/** Summarise sample rows (objects with numeric-or-empty fields) and events into a result record. */
export function summarise(rows, events) {
  const stats = (key) => {
    const v = rows
      .map((r) => r[key])
      .filter((x) => x !== '' && x !== null && x !== undefined)
      .map(Number)
      .filter(Number.isFinite);
    if (!v.length) return null;
    return {
      min: round1(Math.min(...v)),
      avg: round1(v.reduce((a, b) => a + b, 0) / v.length),
      max: round1(Math.max(...v)),
      first: v[0],
      last: v[v.length - 1],
    };
  };
  const start = rows.length ? rows[0].time : null;
  const end = rows.length ? rows[rows.length - 1].time : null;
  const hours = start && end ? round1((Date.parse(end) - Date.parse(start)) / 3_600_000) : 0;
  const throttled = rows.some(
    (r) => r.throttledOccurred === 'true' || r.throttledOccurred === true,
  );
  const heap = stats('heapMb');
  return {
    start,
    end,
    hours,
    samples: rows.length,
    cpuPct: stats('cpuPct'),
    memUsedMb: stats('memUsedMb'),
    browserRssMb: stats('browserRssMb'),
    heapMb: heap,
    heapGrowthMbPerHour: heap && hours > 0 ? round1((heap.last - heap.first) / hours) : null,
    fps: stats('fps'),
    tempC: stats('tempC'),
    throttled,
    restarts: events.filter((e) => e.kind === 'restart').length,
    gaps: events.filter((e) => e.kind === 'gap').length,
    pageErrors: rows.reduce((n, r) => n + (Number(r.errors) || 0), 0),
  };
}

/** Pass/fail against the S-01 soak thresholds (see README). */
export function verdict(s) {
  const reasons = [];
  if (s.hours < 24) reasons.push(`ran ${s.hours} h, need 24`);
  if (s.restarts > 0) reasons.push(`${s.restarts} restart(s)`);
  if (s.gaps > 0) reasons.push(`${s.gaps} heartbeat gap(s)`);
  if (s.throttled) reasons.push('thermal/voltage throttling occurred');
  if (s.tempC && s.tempC.max >= 80) reasons.push(`peak ${s.tempC.max} °C (limit 80)`);
  if (s.cpuPct && s.cpuPct.avg > 50) reasons.push(`average CPU ${s.cpuPct.avg}% (limit 50)`);
  if (s.heapGrowthMbPerHour !== null && s.heapGrowthMbPerHour > 2)
    reasons.push(`JS heap grows ${s.heapGrowthMbPerHour} MB/h (limit 2)`);
  if (s.fps && s.fps.min < 20) reasons.push(`frame rate dipped to ${s.fps.min} fps (limit 20)`);
  return { pass: reasons.length === 0, reasons };
}

export const CSV_COLUMNS = [
  'time',
  'cpuPct',
  'memUsedMb',
  'memTotalMb',
  'browserRssMb',
  'tempC',
  'throttledNow',
  'throttledOccurred',
  'session',
  'heartbeatAgeSec',
  'pageUptimeSec',
  'heapMb',
  'fps',
  'longTasks',
  'errors',
];

export function toCsvLine(row) {
  return CSV_COLUMNS.map((c) =>
    row[c] === null || row[c] === undefined ? '' : String(row[c]).replace(/[,\n]/g, ' '),
  ).join(',');
}

export function parseCsv(text) {
  const lines = text.split(/\r?\n/).filter(Boolean);
  if (!lines.length) return [];
  const header = lines[0].split(',');
  return lines.slice(1).map((l) => {
    const cells = l.split(',');
    return Object.fromEntries(header.map((h, i) => [h, cells[i] ?? '']));
  });
}

function round1(n) {
  return Math.round(n * 10) / 10;
}
