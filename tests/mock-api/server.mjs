// Mock API server for end-to-end tests (F-08). Serves the production build with an SPA fallback and
// answers /api from fixtures, so e2e runs offline and spends no third-party API quota.
//
//   node tests/mock-api/server.mjs [--port 4300] [--static dist/smart-mirror/browser]
//
// /api/settings and /api/profile are the real F-05 and C-01 routes on throwaway files, so e2e
// exercises the actual handlers.
import { mkdtempSync, readFileSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createProfileRoute } from '../../server/routes/profile/profile-route.mjs';
import { createSettingsRoute } from '../../server/routes/settings/settings-route.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const fixture = (name) => JSON.parse(readFileSync(join(here, '..', 'fixtures', name), 'utf8'));

/** Mocked GET routes; each must be declared in contracts/openapi.yaml (checked by mock-api.test). */
export const MOCK_ROUTES = {
  '/api/weather': () => fixture('weather.json'),
  '/api/news': () => fixture('news.json'),
};

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
};

/**
 * @param {{ staticDir?: string, settingsFile?: string }} [options]
 * @returns {import('node:http').Server}
 */
export function createMockServer(options = {}) {
  const staticDir = options.staticDir ? resolve(options.staticDir) : null;
  const dataDir = mkdtempSync(join(tmpdir(), 'mirror-e2e-'));
  const settingsFile = options.settingsFile ?? join(dataDir, 'settings.json');
  const settings = createSettingsRoute({ file: settingsFile });
  const profile = createProfileRoute({ file: join(dataDir, 'profile.json') });

  return createServer(async (req, res) => {
    const path = decodeURIComponent((req.url ?? '/').split('?')[0]);
    if (await settings(req, res)) return;
    if (await profile(req, res)) return;

    if (path.startsWith('/api/')) {
      const route = MOCK_ROUTES[path];
      if (route && req.method === 'GET') return json(res, 200, route());
      return json(res, 404, { code: 'NOT_FOUND', message: `No mock for ${req.method} ${path}.` });
    }

    if (!staticDir) return json(res, 404, { code: 'NOT_FOUND', message: 'No static files.' });
    const file = normalize(join(staticDir, path));
    if (file !== staticDir && !file.startsWith(staticDir + sep)) {
      res.statusCode = 403;
      return res.end();
    }
    const target = (await isFile(file)) ? file : join(staticDir, 'index.html');
    try {
      const body = await readFile(target);
      res.setHeader('Content-Type', TYPES[extname(target)] ?? 'application/octet-stream');
      res.end(body);
    } catch {
      res.statusCode = 404;
      res.end('Build not found. Run `npm run build` first.');
    }
  });
}

async function isFile(path) {
  try {
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
}

function json(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const arg = (name, fallback) => {
    const i = process.argv.indexOf(name);
    return i > -1 ? process.argv[i + 1] : fallback;
  };
  const port = Number(arg('--port', '4300'));
  const staticDir = arg('--static', 'dist/smart-mirror/browser');
  createMockServer({ staticDir }).listen(port, '127.0.0.1', () => {
    console.log(`mock API and app on http://127.0.0.1:${port}`);
  });
}
