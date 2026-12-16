// Checks for the kiosk launcher (F-02). Run with `npm run test:kiosk`.
// The dry run needs bash and sed (Linux, macOS, Git Bash); it is skipped where they are missing.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const script = join(here, 'mirror-kiosk.sh');
const launcher = readFileSync(script, 'utf8');
const hasBash = spawnSync('bash', ['-c', 'command -v sed'], { encoding: 'utf8' }).status === 0;

test('launcher and installer use LF line endings (bash rejects CRLF)', () => {
  for (const file of ['mirror-kiosk.sh', 'install.sh', 'mirror-kiosk.desktop']) {
    assert.ok(!readFileSync(join(here, file), 'utf8').includes('\r'), file);
  }
});

test('launcher and installer are valid bash', { skip: !hasBash }, () => {
  for (const file of ['mirror-kiosk.sh', 'install.sh']) {
    const result = spawnSync('bash', ['-n', join(here, file).replace(/\\/g, '/')], {
      encoding: 'utf8',
    });
    assert.equal(result.status, 0, `${file}: ${result.stderr}`);
  }
});

test('launcher starts Chromium full screen with no prompts (AC1)', () => {
  for (const flag of [
    '--kiosk',
    '--start-fullscreen',
    '--noerrdialogs',
    '--disable-infobars',
    '--no-first-run',
    '--hide-crash-restore-bubble',
    '--password-store=basic',
  ]) {
    assert.ok(launcher.includes(`  ${flag}\n`), `missing ${flag}`);
  }
});

test('launcher waits for the app no longer than fits the 60 s boot budget (AC1)', () => {
  const wait = Number(/MIRROR_WAIT_SECONDS:-(\d+)/.exec(launcher)?.[1]);
  assert.ok(wait > 0 && wait <= 45, `wait ${wait}s`);
});

test('launcher relaunches the browser when it exits or crashes', () => {
  assert.match(launcher, /while true; do[\s\S]*"\$browser" "\$\{BROWSER_FLAGS\[@\]\}"[\s\S]*done/);
});

test('desktop autostart entry runs the installed launcher', () => {
  const entry = readFileSync(join(here, 'mirror-kiosk.desktop'), 'utf8');
  assert.match(entry, /^\[Desktop Entry\]$/m);
  assert.match(entry, /^Type=Application$/m);
  assert.match(entry, /^Exec=.*\.local\/share\/smart-mirror\/mirror-kiosk\.sh/m);
});

test('dry run clears the restore flags and prints the command', { skip: !hasBash }, () => {
  const home = mkdtempSync(join(tmpdir(), 'mirror-kiosk-'));
  try {
    const profile = join(home, 'profile');
    mkdirSync(join(profile, 'Default'), { recursive: true });
    const prefs = join(profile, 'Default', 'Preferences');
    writeFileSync(
      prefs,
      '{"profile":{"exit_type":"Crashed","exited_cleanly": false,"name":"Mirror"},"x":1}',
    );

    const result = spawnSync('bash', [script.replace(/\\/g, '/')], {
      encoding: 'utf8',
      env: {
        ...process.env,
        HOME: home,
        MIRROR_KIOSK_CONFIG: join(home, 'none.env'),
        MIRROR_KIOSK_DRY_RUN: '1',
        MIRROR_BROWSER: 'chromium',
        MIRROR_PROFILE_DIR: profile.replace(/\\/g, '/'),
        MIRROR_URL: 'http://127.0.0.1:3000/',
      },
    });

    assert.equal(result.status, 0, result.stderr);
    const command = result.stdout.trim();
    assert.match(command, /^chromium --kiosk /);
    assert.ok(command.endsWith(' http://127.0.0.1:3000/'), command);
    assert.ok(command.includes('--user-data-dir='), command);
    assert.equal(
      readFileSync(prefs, 'utf8'),
      '{"profile":{"exit_type":"Normal","exited_cleanly":true,"name":"Mirror"},"x":1}',
    );
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
