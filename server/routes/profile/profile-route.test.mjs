// Checks for the /api/profile route (C-01). Run with `npm run test:server`.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createProfileRoute } from './profile-route.mjs';

const dir = mkdtempSync(join(tmpdir(), 'mirror-profile-'));
const file = join(dir, 'nested', 'profile.json');
let server;
let base;

/** Starts a fresh route each time, like a proxy restart. */
function listen() {
  const route = createProfileRoute({ file });
  server = createServer(async (req, res) => {
    if (!(await route(req, res))) {
      res.statusCode = 404;
      res.end();
    }
  });
  return new Promise((done) =>
    server.listen(0, '127.0.0.1', () => {
      base = `http://127.0.0.1:${server.address().port}/api/profile`;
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

test('GET with no file returns the empty default profile', async () => {
  const res = await fetch(base);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(body.topics, []);
  assert.deepEqual(body.blockedSources, []);
  assert.equal(body.ttsSettings.rate, 1);
});

test('PUT saves a topic and it survives a restart (AC1)', async () => {
  const current = await (await fetch(base)).json();
  const res = await put({ ...current, topics: ['Formula 1'] });
  assert.equal(res.status, 200);
  assert.deepEqual((await res.json()).topics, ['Formula 1']);

  await close();
  await listen();
  assert.deepEqual((await (await fetch(base)).json()).topics, ['Formula 1']);
});

test('PUT rejects a duplicate or empty entry and keeps the profile (AC3)', async () => {
  const current = await (await fetch(base)).json();
  for (const topics of [['Formula 1', 'formula 1'], ['']]) {
    const res = await put({ ...current, topics });
    assert.equal(res.status, 400);
    const error = await res.json();
    assert.equal(error.code, 'BAD_REQUEST');
    assert.match(error.message, /Topics (already contains|must not contain an empty entry)/);
  }
  assert.deepEqual(await (await fetch(base)).json(), current);
});

test('PUT accepts a very long list', async () => {
  const current = await (await fetch(base)).json();
  const keywords = Array.from({ length: 500 }, (_, i) => `keyword ${i} `.padEnd(200, 'x'));
  const res = await put({ ...current, keywords });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).keywords.length, 500);
});

test('PUT rejects a body that is not JSON', async () => {
  assert.equal((await put('{not json')).status, 400);
});

test('a corrupted profile file falls back to the defaults', async () => {
  writeFileSync(file, '{"topics": ["Space"], oops', 'utf8');
  assert.deepEqual((await (await fetch(base)).json()).topics, []);
});

test('keys added after an upgrade get their defaults; valid old keys are kept', async () => {
  writeFileSync(file, JSON.stringify({ topics: ['Space'], legacy: true }), 'utf8');
  const body = await (await fetch(base)).json();
  assert.deepEqual(body.topics, ['Space']);
  assert.deepEqual(body.keywords, []);
  assert.equal('legacy' in body, false);
});

test('two edits at once: the last write wins and the file stays valid JSON', async () => {
  const current = await (await fetch(base)).json();
  const [first, second] = await Promise.all([
    put({ ...current, topics: ['A'] }),
    put({ ...current, topics: ['B'] }),
  ]);
  assert.equal(first.status, 200);
  assert.equal(second.status, 200);
  const saved = JSON.parse(readFileSync(file, 'utf8'));
  assert.ok(['A', 'B'].includes(saved.topics[0]));
  assert.deepEqual((await (await fetch(base)).json()).topics, saved.topics);
});

test('other methods and paths are left alone or refused', async () => {
  assert.equal((await fetch(base, { method: 'DELETE' })).status, 405);
  assert.equal((await fetch(base.replace('/profile', '/other'))).status, 404);
});
