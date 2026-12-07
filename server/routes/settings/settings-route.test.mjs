// Checks for the /api/settings route (F-05). Run with `npm run test:server`.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createSettingsRoute } from './settings-route.mjs';

const dir = mkdtempSync(join(tmpdir(), 'mirror-settings-'));
const file = join(dir, 'nested', 'settings.json');
let server;
let base;

/** Starts a fresh route each time, like a proxy restart. */
function listen() {
  const route = createSettingsRoute({ file });
  server = createServer(async (req, res) => {
    if (!(await route(req, res))) {
      res.statusCode = 404;
      res.end();
    }
  });
  return new Promise((done) =>
    server.listen(0, '127.0.0.1', () => {
      base = `http://127.0.0.1:${server.address().port}/api/settings`;
      done();
    }),
  );
}

function close() {
  return new Promise((done) => server.close(done));
}

before(listen);
after(async () => {
  await close();
  rmSync(dir, { recursive: true, force: true });
});

const put = (body) =>
  fetch(base, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

test('GET with no file returns the defaults', async () => {
  const res = await fetch(base);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.units, 'metric');
  assert.deepEqual(body.refreshIntervals, { weatherMin: 15, newsMin: 30 });
});

test('PUT saves valid settings and they survive a restart (AC3)', async () => {
  const current = await (await fetch(base)).json();
  const res = await put({ ...current, units: 'imperial', clockFormat: '12h' });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).units, 'imperial');

  await close();
  await listen();
  const reloaded = await (await fetch(base)).json();
  assert.equal(reloaded.units, 'imperial');
  assert.equal(reloaded.clockFormat, '12h');
});

test('PUT rejects an invalid value and keeps the previous settings (AC2)', async () => {
  const current = await (await fetch(base)).json();
  const res = await put({ ...current, refreshIntervals: { weatherMin: 0, newsMin: 30 } });
  assert.equal(res.status, 400);
  const error = await res.json();
  assert.equal(error.code, 'BAD_REQUEST');
  assert.match(error.message, /Weather refresh interval/);
  assert.deepEqual(await (await fetch(base)).json(), current);
});

test('PUT rejects a body that is not JSON', async () => {
  const res = await put('{not json');
  assert.equal(res.status, 400);
});

test('a corrupted settings file falls back to the defaults', async () => {
  writeFileSync(file, '{"units": "imperial", oops', 'utf8');
  const body = await (await fetch(base)).json();
  assert.equal(body.units, 'metric');
});

test('keys added after an upgrade get their defaults; valid old keys are kept', async () => {
  writeFileSync(file, JSON.stringify({ units: 'imperial', legacy: true }), 'utf8');
  const body = await (await fetch(base)).json();
  assert.equal(body.units, 'imperial');
  assert.equal(body.newsCountry, 'GB');
  assert.equal('legacy' in body, false);
});

test('two edits at once: the last write wins and the file stays valid JSON', async () => {
  const current = await (await fetch(base)).json();
  const [first, second] = await Promise.all([
    put({ ...current, newsCountry: 'US' }),
    put({ ...current, newsCountry: 'DE' }),
  ]);
  assert.equal(first.status, 200);
  assert.equal(second.status, 200);
  const saved = JSON.parse(readFileSync(file, 'utf8'));
  assert.ok(['US', 'DE'].includes(saved.newsCountry));
  assert.equal((await (await fetch(base)).json()).newsCountry, saved.newsCountry);
});

test('other methods and paths are left alone or refused', async () => {
  assert.equal((await fetch(base, { method: 'DELETE' })).status, 405);
  assert.equal((await fetch(base.replace('/settings', '/other'))).status, 404);
});
