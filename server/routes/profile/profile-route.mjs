// GET/PUT /api/profile (C-01, CT-3). Framework-free so the proxy (F-04) can mount it as is:
//   const profile = createProfileRoute();
//   http.createServer(async (req, res) => { if (await profile(req, res)) return; ... });
// Node loads the shared .ts schema with its built-in type stripping (Node >= 22.18 / 24).
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import {
  normalizeProfile,
  validateProfile,
} from '../../../src/app/features/profile/profile-schema.ts';

export const PROFILE_PATH = '/api/profile';
/** Bodies larger than this are refused; even full lists (500 entries of 200 chars) fit. */
const MAX_BODY_BYTES = 2 * 1024 * 1024;

/**
 * @typedef {import('node:http').IncomingMessage} Req
 * @typedef {import('node:http').ServerResponse} Res
 */

/**
 * @param {{ file?: string }} [options] Profile file. Defaults to $PROFILE_FILE, then
 *   data/profile.json under the working directory.
 * @returns {(req: Req, res: Res) => Promise<boolean>} Resolves true when it handled the request.
 */
export function createProfileRoute(options = {}) {
  const file = resolve(options.file ?? process.env.PROFILE_FILE ?? 'data/profile.json');
  /** Writes run one after another, so the last PUT to arrive is the one that stays. */
  let writes = Promise.resolve();

  async function read() {
    try {
      return normalizeProfile(JSON.parse(await readFile(file, 'utf8')));
    } catch {
      // Missing or corrupted file: defaults (normalizeProfile also fills keys added later).
      return normalizeProfile(undefined);
    }
  }

  function save(profile) {
    const job = writes.then(async () => {
      await mkdir(dirname(file), { recursive: true });
      const temp = `${file}.${process.pid}.tmp`;
      await writeFile(temp, JSON.stringify(profile, null, 2) + '\n', 'utf8');
      await rename(temp, file);
    });
    writes = job.catch(() => undefined);
    return job;
  }

  return async function handle(req, res) {
    const path = (req.url ?? '').split('?')[0];
    if (path !== PROFILE_PATH) return false;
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
            message: tooLarge ? 'Profile is too large.' : 'Profile must be JSON.',
          });
          return true;
        }
        const errors = validateProfile(body);
        if (errors.length > 0) {
          send(res, 400, { code: 'BAD_REQUEST', message: errors.join(' ') });
          return true;
        }
        const profile = normalizeProfile(body);
        await save(profile);
        send(res, 200, profile);
      } else {
        res.setHeader('Allow', 'GET, PUT');
        send(res, 405, { code: 'BAD_REQUEST', message: `${req.method} is not allowed here.` });
      }
    } catch {
      send(res, 500, { code: 'UPSTREAM', message: 'Profile could not be saved.' });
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
