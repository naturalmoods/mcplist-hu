import { expect, test } from '@playwright/test';

const WIDTHS = [...Array.from({ length: 23 }, (_, i) => 320 + 5 * i), 384, 392, 393, 396].sort((a, b) => a - b);

// Asztali módban a görgetősáv is helyet foglal, telefonon nem: más szélességnél fogy el a hely.
for (const isMobile of [true, false]) {
  test(`a fejléc a betűtípus betöltésekor nem vált magasságot (${isMobile ? 'telefon' : 'asztali'})`, async ({ browser, baseURL }) => {
    const open = async (fonts: boolean) => {
      const page = await browser.newPage({ baseURL, isMobile, viewport: { width: 390, height: 844 } });
      if (!fonts) await page.route(/\.woff2/, (route) => route.abort());
      await page.goto('/meres/');
      await page.evaluate(() => document.fonts.ready);
      expect(await page.evaluate(() => [...document.fonts].some((font) => font.status === 'loaded'))).toBe(fonts);
      return page;
    };
    const [before, after] = [await open(false), await open(true)];
    const jumps: string[] = [];
    for (const width of WIDTHS) {
      const heights: number[] = [];
      for (const page of [before, after]) {
        await page.setViewportSize({ width, height: 844 });
        heights.push(await page.locator('.top').evaluate((el: HTMLElement) => el.offsetHeight));
        const box = await page.evaluate(() => ({
          room: document.documentElement.clientWidth,
          // A görgetősáv helyét a clientWidth nem vonja le, a body szélessége igen.
          body: document.body.getBoundingClientRect().right,
          scroll: document.documentElement.scrollWidth,
          ends: [...document.querySelectorAll('.top a')].map((a) => a.getBoundingClientRect().right),
        }));
        expect(box.scroll, `vízszintes görgetés ${width} px-en`).toBeLessThanOrEqual(box.room);
        expect(box.ends).toHaveLength(3);
        expect(Math.max(...box.ends), `kilógó link ${width} px-en`).toBeLessThanOrEqual(box.body);
      }
      if (heights[0] !== heights[1]) jumps.push(`${width}: ${heights.join(' → ')}`);
    }
    expect(jumps).toEqual([]);
    await before.close();
    await after.close();
  });
}
