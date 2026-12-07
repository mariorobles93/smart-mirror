// GET/PUT /api/settings (F-05, CT-3). Framework-free so the proxy (F-04) can mount it as is:
//   const settings = createSettingsRoute();
//   http.createServer(async (req, res) => { if (await settings(req, res)) return; ... });
// Node loads the shared .ts schema with its built-in type stripping (Node >= 22.18 / 24).
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import {
  normalizeSettings,
  validateSettings,
} from '../../../src/app/core/config/settings-schema.ts';

export const SETTINGS_PATH = '/api/settings';
/** Bodies larger than this are refused; real settings are a few hundred bytes. */
const MAX_BODY_BYTES = 64 * 1024;

/**
 * @typedef {import('node:http').IncomingMessage} Req
 * @typedef {import('node:http').ServerResponse} Res
 */

/**
 * @param {{ file?: string }} [options] Settings file. Defaults to $SETTINGS_FILE, then
 *   data/settings.json under the working directory.
 * @returns {(req: Req, res: Res) => Promise<boolean>} Resolves true when it handled the request.
 */
export function createSettingsRoute(options = {}) {
  const file = resolve(options.file ?? process.env.SETTINGS_FILE ?? 'data/settings.json');
  /** Writes run one after another, so the last PUT to arrive is the one that stays. */
  let writes = Promise.resolve();

  async function read() {
    try {
      return normalizeSettings(JSON.parse(await readFile(file, 'utf8')));
    } catch {
      // Missing or corrupted file: defaults (normalizeSettings also fills keys added later).
      return normalizeSettings(undefined);
    }
  }

  function save(settings) {
    const job = writes.then(async () => {
      await mkdir(dirname(file), { recursive: true });
      const temp = `${file}.${process.pid}.tmp`;
      await writeFile(temp, JSON.stringify(settings, null, 2) + '\n', 'utf8');
      await rename(temp, file);
    });
    writes = job.catch(() => undefined);
    return job;
  }

  return async function handle(req, res) {
    const path = (req.url ?? '').split('?')[0];
    if (path !== SETTINGS_PATH) return false;
    try {
      if (req.method === 'GET') {
        send(res, 200, await read());
      } else if (req.method === 'PUT') {
        let body;
        try {
          body = JSON.parse(await readBody(req));
        } catch (err) {
          const tooLarge = err instanceof Error && err.message === 'too large';
          send(res, tooLarge ? 413 : 400, {
            code: 'BAD_REQUEST',
            message: tooLarge ? 'Settings are too large.' : 'Settings must be JSON.',
          });
          return true;
        }
        const errors = validateSettings(body);
        if (errors.length > 0) {
          send(res, 400, { code: 'BAD_REQUEST', message: errors.join(' ') });
          return true;
        }
        const settings = normalizeSettings(body);
        await save(settings);
        send(res, 200, settings);
      } else {
        res.setHeader('Allow', 'GET, PUT');
        send(res, 405, { code: 'BAD_REQUEST', message: `${req.method} is not allowed here.` });
      }
    } catch {
      send(res, 500, { code: 'UPSTREAM', message: 'Settings could not be saved.' });
    }
    return true;
  };
}

/** @param {Req} req */
async function readBody(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new Error('too large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/** @param {Res} res @param {number} status @param {unknown} body */
function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}
