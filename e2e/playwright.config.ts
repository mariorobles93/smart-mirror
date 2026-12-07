import { defineConfig, devices } from '@playwright/test';

/*
 * End-to-end tests (F-08). They run against the production build served by the mock API server,
 * at the mirror's 1080x1920 portrait size, in a fixed time zone and locale, fully offline.
 * Locally, `PW_CHANNEL=chrome` (or msedge) drives an installed browser instead of Playwright's own.
 */
const PORT = 4300;
const CI = !!process.env['CI'];

export default defineConfig({
  testDir: '.',
  outputDir: '../test-results',
  fullyParallel: true,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  reporter: CI
    ? [['list'], ['html', { open: 'never', outputFolder: '../playwright-report' }]]
    : 'list',
  use: {
    ...devices['Desktop Chrome'],
    channel: process.env['PW_CHANNEL'] || undefined,
    baseURL: `http://127.0.0.1:${PORT}`,
    viewport: { width: 1080, height: 1920 },
    deviceScaleFactor: 1,
    timezoneId: 'Europe/London',
    locale: 'en-GB',
    colorScheme: 'dark',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON tests/mock-api/server.mjs --port ${PORT}`,
    cwd: '..',
    url: `http://127.0.0.1:${PORT}/api/settings`,
    reuseExistingServer: !CI,
    timeout: 30_000,
  },
});
