import { test, expect } from '@playwright/test';

// A fejrész pixeles háttere: CSS négyzetek, kép, kör és mozgás nélkül.
for (const width of [320, 390, 640, 800, 1024, 1200, 1280, 1920]) test(`a fejrész háttere álló, éles négyzetek ${width} px-en`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await page.goto('/');
  const layers = await page.locator('.band').evaluate((el) => ['::before', '::after'].map((pseudo) => {
    const { backgroundImage, animationName, boxShadow } = getComputedStyle(el, pseudo);
    return { backgroundImage, animationName, boxShadow };
  }));
  for (const layer of layers) expect(layer).toMatchObject({ backgroundImage: 'none', animationName: 'none' });
  // Minden árnyék elmosás és szétterülés nélküli, vagyis éles szélű négyzet.
  const squares = layers[1]!.boxShadow.split(/,(?![^(]*\))/);
  // Keskenyebb ablakban szándékosan kevés van, a szöveg egyenletes alapon fut.
  expect(squares.length).toBeGreaterThan(width > 1184 ? 10 : 5);
  for (const square of squares) expect(square).toMatch(/px 0px 0px$/);
  // Egy sor sincs félbevágva a sáv alján, és a nagy minta utolsó sora pontosan az aljáig ér.
  const edge = await page.locator('.band').evaluate((el) => {
    const style = getComputedStyle(el, '::after');
    const size = parseFloat(style.fontSize);
    const height = el.getBoundingClientRect().height;
    const tops = style.boxShadow.split(/,(?![^(]*\))/).map((s) => parseFloat(s.match(/-?[\d.]+(?=px)/g)![1]!) - size);
    return { cut: tops.filter((y) => y < height - 1 && y + size > height + 1), strip: height - Math.max(...tops) - size };
  });
  expect(edge.cut).toEqual([]);
  if (width > 1184) expect(Math.abs(edge.strip)).toBeLessThanOrEqual(1);
  // Telefonnál szélesebben egy négyzet sem ér a főcím és a bevezető sorai mögé, gépen a beküldés címe és leírása mögé sem (az ott nem kártyán áll).
  if (width > 672) expect(await page.locator('.band').evaluate((el) => {
    const style = getComputedStyle(el, '::after');
    const size = parseFloat(style.fontSize);
    const band = el.getBoundingClientRect();
    const lines = [...el.querySelectorAll(innerWidth >= 1024 ? '.intro :is(h1, p), .add :is(h2, p)' : '.intro :is(h1, p)')].flatMap((node) => {
      const range = document.createRange();
      range.selectNodeContents(node);
      return [...range.getClientRects()];
    });
    return style.boxShadow.split(/,(?![^(]*\))/).filter((shadow) => {
      const [dx, dy] = shadow.match(/-?[\d.]+(?=px)/g)!.map(Number) as [number, number];
      const x = band.x + band.width / 2 + innerWidth / 2 - size + dx;
      const y = band.y - size + dy;
      return lines.some((line) => x < line.right && x + size > line.left && y < line.bottom && y + size > line.top);
    });
  })).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});
