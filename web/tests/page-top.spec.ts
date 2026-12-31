import { test, expect } from '@playwright/test';
import { listed } from '../src/lib/catalog';

for (const path of ['/', '/meres', ...listed().slice(0, 1).map((i) => `/info/${i.entry.host}/`), '/nincs-ilyen-oldal-xyz']) {
  test(`a lap a fejléccel kezdődik, az ugrólink az első fókuszálható elem: ${path}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(path);
    await expect(page.locator('nav[aria-label="Katalógusok"]')).toHaveCount(0);
    expect(await page.locator('header.top').evaluate((el) => el.getBoundingClientRect().top)).toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.keyboard.press('Tab');
    await expect(page.locator('.skip')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.locator('header.top .brand')).toBeFocused();
  });
}

test('rövid lapon a lábléc a képernyő alján áll, a fejléc nem nyúlik meg', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1400 });
  await page.goto('/nincs-ilyen-oldal-xyz');
  const box = await page.evaluate(() => ({ header: document.querySelector('header')!.offsetHeight, foot: document.querySelector('footer')!.getBoundingClientRect().bottom }));
  expect(box.header).toBeLessThan(120);
  expect(box.foot).toBeCloseTo(1400, 0);
});
