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
    // No widgets are registered yet: only the (empty) overlay layer is in the DOM.
    await expect(page.locator('[data-zone]')).toHaveCount(1);
  });

  test('unknown routes fall back to the mirror', async ({ page }) => {
    await page.goto('/no-such-page');
    await expect(page).toHaveURL(/\/mirror$/);
  });
});
