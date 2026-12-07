// Checks for the e2e mock API (F-08): it only mocks routes the contract declares (CT-3), its
// fixtures carry the CT-1 fields, and it answers offline. Run with `npm run test:server`.
import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { validateSettings } from '../../src/app/core/config/settings-schema.ts';
import { MOCK_ROUTES, createMockServer } from './server.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const openapi = readFileSync(join(here, '..', '..', 'contracts', 'openapi.yaml'), 'utf8');
const fixture = (name) => JSON.parse(readFileSync(join(here, '..', 'fixtures', name), 'utf8'));

/** `{ '/api/news': ['get'], ... }` from the OpenAPI skeleton (two-space path keys, methods below). */
function declaredRoutes() {
  const routes = {};
  let current = null;
  for (const line of openapi.split(/\r?\n/)) {
    const path = /^ {2}(\/api\/[^:]+):\s*$/.exec(line);
    if (path) {
      current = path[1];
      routes[current] = [];
      continue;
    }
    const method = /^ {4}(get|put|post|patch|delete):/.exec(line);
    if (method && current) routes[current].push(method[1]);
    else if (/^\S/.test(line)) current = null;
  }
  return routes;
}

const dir = mkdtempSync(join(tmpdir(), 'mirror-mock-'));
let server;
let base;

before(async () => {
  const staticDir = join(dir, 'www');
  mkdirSync(join(staticDir, 'assets'), { recursive: true });
  writeFileSync(join(staticDir, 'index.html'), '<!doctype html><title>app</title>');
  writeFileSync(join(staticDir, 'assets', 'a.js'), 'export {};');
  server = createMockServer({ staticDir, settingsFile: join(dir, 'settings.json') });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((done) => server.close(done));
  rmSync(dir, { recursive: true, force: true });
});

test('every mocked route is declared in contracts/openapi.yaml (CT-3)', () => {
  const declared = declaredRoutes();
  for (const path of [...Object.keys(MOCK_ROUTES), '/api/settings']) {
    assert.ok(declared[path]?.includes('get'), `${path} GET is not in openapi.yaml`);
  }
  assert.ok(declared['/api/settings'].includes('put'));
});

test('weather fixture has the CT-1 WeatherData fields', () => {
  const { data, fetchedAt, stale } = fixture('weather.json');
  assert.equal(typeof stale, 'boolean');
  assert.ok(!Number.isNaN(Date.parse(fetchedAt)));
  for (const key of ['location', 'timezone', 'current', 'hourly', 'daily']) assert.ok(key in data);
  for (const key of ['temp', 'feelsLike', 'humidity', 'windSpeed', 'sunrise', 'sunset']) {
    assert.ok(key in data.current, key);
  }
});

test('news fixture has the CT-1 NewsArticle fields', () => {
  const { data } = fixture('news.json');
  assert.ok(data.length > 0);
  for (const article of data) {
    for (const key of ['id', 'title', 'source', 'publishedAt', 'link']) assert.ok(key in article);
    assert.ok(!Number.isNaN(Date.parse(article.publishedAt)));
  }
});

test('settings fixture is valid AppSettings', () => {
  assert.deepEqual(validateSettings(fixture('settings.json')), []);
});

test('serves fixtures, settings, static files and an SPA fallback (AC2)', async () => {
  assert.deepEqual(
    await (await fetch(`${base}/api/weather?lat=1&lon=2`)).json(),
    fixture('weather.json'),
  );
  assert.deepEqual(await (await fetch(`${base}/api/news`)).json(), fixture('news.json'));
  assert.equal((await (await fetch(`${base}/api/settings`)).json()).units, 'metric');
  assert.equal((await fetch(`${base}/api/unknown`)).status, 404);
  assert.match(await (await fetch(`${base}/assets/a.js`)).text(), /export/);
  assert.match(await (await fetch(`${base}/mirror`)).text(), /<title>app/);
  assert.equal((await fetch(`${base}/..%2f..%2fsecret`)).status, 403);
});
