import { test, expect } from '@playwright/test';
import { listed } from '../src/lib/catalog';
import site from '../site.json' with { type: 'json' };

for (const path of ['/', '/meres/', ...listed().slice(0, 1).map((i) => `/info/${i.entry.host}/`), '/nincs-ilyen-oldal-xyz']) {
  test(`a lábléc bemutatja a katalógus MCP szerverét: ${path}`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto(path);
    const foot = page.locator('.foot');
    await expect(foot).toContainText('MCP szerver');
    await expect(foot).toContainText('AI asszisztens');
    await expect(foot).toContainText('regisztráció nélkül');
    const code = foot.locator('code');
    await expect(code).toHaveText(`${site.url}/mcp`);
    expect(await code.evaluate((el) => getComputedStyle(el).userSelect)).not.toBe('none');
    const box = (await code.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await expect(foot).toContainText('Üzemeltető: Cre-Art Stúdió Bt.');
    await expect(foot.getByRole('link', { name: 'GitHub' })).toHaveAttribute('href', 'https://github.com/naturalmoods/mcplist-hu');
    if (listed().length) await expect(foot.locator('time')).toBeVisible();
    await foot.getByRole('link', { name: 'Részletek' }).click();
    await expect(page).toHaveURL(/\/meres\/#mcp$/);
    await expect(page.locator('#mcp')).toBeInViewport();
  });
}
