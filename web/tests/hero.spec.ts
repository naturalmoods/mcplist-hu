import { expect, test, type Browser, type Page } from '@playwright/test';
import { listed } from '../src/lib/catalog';

test.skip(listed().length === 0, 'üres katalógus');

// Mozgás nélkül: a beúszás közben a mért dobozok még elmozdulnának.
async function open(browser: Browser, baseURL: string, width: number, { fonts = true, dpr = 1 } = {}): Promise<Page> {
  const page = await browser.newPage({ baseURL, viewport: { width, height: 900 }, deviceScaleFactor: dpr, reducedMotion: 'reduce' });
  if (!fonts) await page.route(/\.woff2/, (route) => route.abort());
  await page.goto('/');
  await page.evaluate(() => document.fonts.ready);
  return page;
}

for (const dpr of [1, 2]) test(`a szóköz legalább 0,22em a törzsszövegben, a főcímben és a vezérlőkben (${dpr}x)`, async ({ browser, baseURL }) => {
  for (const width of [320, 390, 1280]) {
    const page = await open(browser, baseURL!, width, { dpr });
    const spaces = await page.evaluate(() => ['.intro h1', '.intro p', '.add h2', '.add p', '.list li p', '.free', '.themes button'].map((selector) => {
      const node = document.querySelector(selector)!;
      const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      const widths: number[] = [];
      while (walker.nextNode()) {
        const text = walker.currentNode as Text;
        for (const { index } of text.data.matchAll(/(?<=\S) (?=\S)/g)) {
          range.setStart(text, index);
          range.setEnd(text, index + 1);
          // A sortörésnél eltűnő szóköz szélessége nulla. A folyó szövegben a kirajzolt, egész képpontra kerekített köz számít: egyenetlenül se legyen szűk.
          const { left, right, width } = range.getBoundingClientRect();
          if (width) widths.push(selector.endsWith('h1') ? width : (Math.round(right * devicePixelRatio) - Math.round(left * devicePixelRatio)) / devicePixelRatio);
        }
      }
      return { selector, em: Math.min(...widths) / parseFloat(getComputedStyle(node).fontSize) };
    }));
    for (const { selector, em } of spaces) expect(em, `${selector}, ${width} px`).toBeGreaterThanOrEqual(0.22);
    await page.close();
  }
});

for (const fonts of [true, false]) test(`gépen a beküldés a keresővel egy sorban áll, a bevezetőnek nincs árva sora (${fonts ? 'webfont' : 'tartalék betű'})`, async ({ browser, baseURL }) => {
  for (const width of [1024, 1185, 1280, 1440, 1920]) {
    const page = await open(browser, baseURL!, width, { fonts });
    const box = async (s: string) => (await page.locator(s).boundingBox())!;
    const [bar, card, intro, ask] = [await box('.bar'), await box('.add form'), await box('.intro p'), await box('.add p')];
    expect(Math.abs(card.y - bar.y), `teteje, ${width} px`).toBeLessThanOrEqual(1);
    expect(Math.abs(card.y + card.height - bar.y - bar.height), `alja, ${width} px`).toBeLessThanOrEqual(1);
    expect(Math.abs(ask.y + ask.height - intro.y - intro.height), `a leírás alja, ${width} px`).toBeLessThanOrEqual(1);
    // A sorok szavai a függőleges helyük szerint.
    const lines = await page.locator('.intro p').evaluate((p) => {
      const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      const rows = new Map<number, number>();
      while (walker.nextNode()) {
        const text = walker.currentNode as Text;
        for (const word of text.data.matchAll(/\S+/g)) {
          range.setStart(text, word.index);
          range.setEnd(text, word.index + word[0].length);
          const y = Math.round(range.getBoundingClientRect().y);
          rows.set(y, (rows.get(y) ?? 0) + 1);
        }
      }
      return [...rows.values()];
    });
    expect(lines.length, `sorok, ${width} px`).toBe(3);
    expect(lines.at(-1), `utolsó sor, ${width} px`).toBeGreaterThanOrEqual(3);
    if (width === 1280) expect((await box('.band')).height).toBeLessThanOrEqual(476);
    await page.close();
  }
});

for (const width of [320, 390, 1024, 1280]) test(`a fejrészben egy kitöltött gomb van, semmi nem lóg ki és nem vágódik le (${width} px)`, async ({ browser, baseURL }) => {
  const page = await open(browser, baseURL!, width);
  const filled = await page.locator('.band button:visible').evaluateAll((all) => all.filter((b) => getComputedStyle(b).backgroundColor !== 'rgba(0, 0, 0, 0)').map((b) => b.textContent));
  expect(filled).toEqual(['Keresés']);
  const cut = await page.locator('.band :is(h1, h2, p, .free, .go, input[name="oldal"])').evaluateAll((all) => all.filter((e) => e.scrollWidth > e.clientWidth).map((e) => e.textContent || e.id));
  expect(cut).toEqual([]);
  for (const target of await page.locator('.add :is(input[name="oldal"], .go)').all()) expect((await target.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await page.close();
});

test('375 px széles telefonon a főcím három sor', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, viewport: { width: 375, height: 700 }, deviceScaleFactor: 2, isMobile: true, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto('/');
  await page.evaluate(() => document.fonts.ready);
  expect(await page.locator('.intro h1').evaluate((h1) => Math.round(h1.getBoundingClientRect().height / parseFloat(getComputedStyle(h1).lineHeight)))).toBe(3);
  await context.close();
});
