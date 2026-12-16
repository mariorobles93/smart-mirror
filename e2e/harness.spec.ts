import weather from '../tests/fixtures/weather.json';
import news from '../tests/fixtures/news.json';
import { expect, test } from './fixtures';

/** Checks on the harness itself, so later stories can rely on it. */
test.describe('test harness', () => {
  test('AC2: weather and news come from fixtures, offline', async ({ page }) => {
    await page.goto('/mirror');
    const result = await page.evaluate(async () => ({
      weather: await (await fetch('/api/weather?lat=51.5&lon=-0.1&units=metric')).json(),
      news: await (await fetch('/api/news?country=GB')).json(),
    }));
    expect(result.weather).toEqual(weather);
    expect(result.news).toEqual(news);
  });

  test('a fake clock controls time in the page', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-03-29T00:58:00Z') });
    await page.goto('/mirror');
    await page.clock.pauseAt(new Date('2026-03-29T00:59:00Z'));
    expect(await page.evaluate(() => new Date().toISOString())).toBe('2026-03-29T00:59:00.000Z');
    await page.clock.fastForward('02:00');
    expect(await page.evaluate(() => new Date().toISOString())).toBe('2026-03-29T01:01:00.000Z');
  });

  test('runs in Europe/London, with the spring and autumn DST changes', async ({ page }) => {
    await page.goto('/mirror');
    const offsets = await page.evaluate(() =>
      [
        '2026-03-29T00:59:00Z', // 00:59 GMT
        '2026-03-29T01:00:00Z', // 02:00 BST: clocks go forward
        '2026-10-25T00:59:00Z', // 01:59 BST
        '2026-10-25T01:00:00Z', // 01:00 GMT: clocks go back
      ].map((iso) => new Date(iso).getTimezoneOffset()),
    );
    expect(offsets).toEqual([0, -60, -60, 0]);
    expect(await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone)).toBe(
      'Europe/London',
    );
  });
});

test.describe('offline guard', () => {
  test.fail(); // the shared guard must fail this test: it calls a real API host
  test('a request to a third-party host fails the test', async ({ page }) => {
    await page.goto('/mirror');
    await page.evaluate(() =>
      fetch('https://api.openweathermap.org/data/2.5/forecast').catch(() => 0),
    );
  });
});
