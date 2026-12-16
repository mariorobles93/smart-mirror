import { expect, test } from './fixtures';

test.describe('mirror screen', () => {
  test('opens on /mirror at 1080x1920 on pure black, with its overlay layer', async ({ page }) => {
    const settings = page.waitForResponse((r) => r.url().endsWith('/api/settings'));
    await page.goto('/');
    await expect(page).toHaveURL(/\/mirror$/);
    expect((await settings).status()).toBe(200);

    const mirror = page.getByRole('main', { name: 'Mirror' });
    await expect(mirror).toBeVisible();
    const box = await mirror.boundingBox();
    expect(box?.width).toBe(1080);
    expect(box?.height).toBe(1920);

    const background = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(background).toBe('rgb(0, 0, 0)');
    // One overlay layer, plus a zone section for each zone that has a registered widget
    // (clock and media in app.config.ts). Empty zones are not rendered.
    await expect(page.locator('[data-zone="overlay"]')).toHaveCount(1);
    await expect(page.locator('section[data-zone="clock"]')).toHaveCount(1);
    await expect(page.locator('section[data-zone="media"]')).toHaveCount(1);
  });

  test('unknown routes fall back to the mirror', async ({ page }) => {
    await page.goto('/no-such-page');
    await expect(page).toHaveURL(/\/mirror$/);
  });
});
