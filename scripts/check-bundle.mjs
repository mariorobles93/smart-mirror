// Post-build gate for the production bundle (F-06 AC2, AC3). Exits non-zero on any failure.
//   1. Lazy routes: each lazy screen's selector is absent from the initial chunks and present in a lazy chunk.
//   2. Secrets: no key-shaped strings, and no value of a secret-named server env var, appear in the output.
// Usage: node scripts/check-bundle.mjs [distBrowserDir]
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const dir = process.argv[2] ?? 'dist/smart-mirror/browser';
const LAZY_SELECTORS = ['app-mirror-shell', 'app-companion-page'];

// Generic shapes of common API keys and private material.
const SECRET_PATTERNS = [
  [/AIza[0-9A-Za-z_-]{35}/, 'Google API key'],
  [/\bsk-[A-Za-z0-9_-]{20,}/, 'sk- style secret key'],
  [/\bgh[pousr]_[A-Za-z0-9]{30,}/, 'GitHub token'],
  [/\bxox[abposr]-[A-Za-z0-9-]{10,}/, 'Slack token'],
  [/AKIA[0-9A-Z]{16}/, 'AWS access key id'],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'private key'],
  [/eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/, 'JWT'],
  [
    /(?:api[_-]?key|apikey|secret|access[_-]?token|client[_-]?secret)["']?\s*[:=]\s*["'][^"'\s]{12,}["']/i,
    'key assignment',
  ],
];
const SECRET_ENV_NAME = /(KEY|TOKEN|SECRET|PASSWORD|PASS)$/i;

function files(root) {
  return readdirSync(root).flatMap((name) => {
    const path = join(root, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

let all;
try {
  all = files(dir);
} catch {
  console.error(`check-bundle: ${dir} not found. Run "ng build" first.`);
  process.exit(1);
}
const text = all.filter((f) => /\.(js|mjs|css|html|json|txt|map)$/.test(f));
const read = (f) => readFileSync(f, 'utf8');
const failures = [];

// 1. Lazy loading. Initial chunks are the scripts referenced from index.html.
const index = read(join(dir, 'index.html'));
const initial = new Set(
  [...index.matchAll(/(?:src|href)="([^"]+\.js)"/g)].map((m) => join(dir, m[1])),
);
for (const f of text.filter((f) => f.endsWith('.js'))) {
  // modulepreload links also point at initial chunks; static imports from main pull more in.
  if (initial.has(f))
    for (const m of read(f).matchAll(/^import[^"']*["']\.\/([^"']+\.js)["']/gm))
      initial.add(join(dir, m[1]));
}
if (initial.size === 0) failures.push('no initial scripts found in index.html');
const lazy = text.filter((f) => f.endsWith('.js') && !initial.has(f));
for (const sel of LAZY_SELECTORS) {
  const inInitial = [...initial].filter((f) => read(f).includes(sel));
  if (inInitial.length)
    failures.push(
      `<${sel}> is in the initial bundle (${inInitial.map((f) => relative(dir, f)).join(', ')}); it must be lazy-loaded`,
    );
  if (!lazy.some((f) => read(f).includes(sel)))
    failures.push(`<${sel}> not found in any lazy chunk`);
}

// 2. Secrets.
const envSecrets = Object.entries(process.env).filter(
  ([k, v]) => SECRET_ENV_NAME.test(k) && v && v.length >= 8,
);
for (const f of text) {
  const body = read(f);
  for (const [re, what] of SECRET_PATTERNS) {
    const m = body.match(re);
    if (m) failures.push(`${relative(dir, f)}: looks like a ${what} ("${m[0].slice(0, 12)}…")`);
  }
  for (const [name, value] of envSecrets) {
    if (body.includes(value))
      failures.push(`${relative(dir, f)}: contains the value of env var ${name}`);
  }
}

if (failures.length) {
  console.error(
    `check-bundle: ${failures.length} problem(s) in ${dir}\n- ${failures.join('\n- ')}`,
  );
  process.exit(1);
}
console.log(
  `check-bundle: OK (${initial.size} initial, ${lazy.length} lazy chunks, ${text.length} files scanned for secrets)`,
);
