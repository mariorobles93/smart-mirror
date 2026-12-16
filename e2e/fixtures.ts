import { test as base, expect } from '@playwright/test';

/**
 * The shared e2e test. Every test fails if the page logs a console error or tries to reach any
 * host other than the local mock server: e2e must pass offline and spend no API quota (F-08 AC2).
 * External requests are aborted, so a slip shows up as a failure rather than a real API call.
 */
export const test = base.extend<{ guard: undefined }>({
  guard: [
    async ({ page, baseURL }, use) => {
      const local = new URL(baseURL ?? 'http://127.0.0.1').host;
      const external: string[] = [];
      const errors: string[] = [];
      await page.route('**/*', (route) => {
        const url = new URL(route.request().url());
        if (url.host === local || url.protocol === 'data:') return route.continue();
        external.push(url.href);
        return route.abort('blockedbyclient');
      });
      page.on('console', (msg) => {
        if (msg.type() === 'error') errors.push(msg.text());
      });
      page.on('pageerror', (err) => errors.push(err.message));
      await use(undefined);
      expect(external, 'requests that left the mock server').toEqual([]);
      expect(errors, 'console errors').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
