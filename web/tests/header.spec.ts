import { test, expect, type Page } from '@playwright/test';
import { listed, topics } from '../src/lib/catalog';

test.skip(listed().length < 21, 'rövid listán nincs mit görgetni');

const edges = (page: Page, selector: string) => page.locator(selector).first().evaluate((el) => { const b = el.getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom) }; });
const middle = (page: Page) => page.evaluate(() => scrollTo({ top: document.querySelector('.list')!.scrollHeight / 2, behavior: 'instant' }));
const by = (page: Page, y: number) => page.evaluate((d) => scrollBy({ top: d, behavior: 'instant' }), y);
const shown = (page: Page) => expect.poll(async () => (await edges(page, '.top')).top).toBe(0);
// Hány képpontérték tér el a másik képtől, vagy ha nincs másik, a kép első képpontjától. A böngészőben számol: a képpontok átküldése másodpercekig tartana.
const differing = (page: Page, png: Buffer, other?: Buffer) => page.evaluate(async ([png, other]) => {
  const read = async (data: string) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const context = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
    context.drawImage(image, 0, 0);
    return context.getImageData(0, 0, image.width, image.height).data;
  };
  const a = await read(png!);
  const b = other && await read(other);
  return a.filter((v, i) => (b ? Math.abs(v - b[i]!) > 40 : v !== a[i % 4])).length;
}, [png.toString('base64'), other?.toString('base64')]);
const gone = (page: Page) => expect.poll(async () => (await edges(page, '.top')).bottom).toBeLessThanOrEqual(0);

for (const width of [1280, 390]) {
  test.describe(`${width} px`, () => {
    test.use({ viewport: { width, height: 800 } });

    test('a fejléc lefelé görgetve eltűnik, felfelé indulva a lista közepén is megjelenik', async ({ page }) => {
      await page.goto('/');
      await shown(page);
      await middle(page);
      await gone(page);
      await by(page, -60);
      await shown(page);
      // Átlátszatlan: a fejléc szöveg fölötti csíkja egyszínű. A csík magasabb a kártyák közénél, tehát kártya is van alatta.
      for (const colorScheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme });
        await expect.poll(async () => differing(page, await page.screenshot({ clip: { x: 0, y: 0, width, height: 16 } })), colorScheme).toBe(0);
      }
      await by(page, 60);
      await gone(page);
    });

    test('szűrés után az első találat teljes egészében látszik a fejléc alatt', async ({ page }) => {
      await page.goto('/');
      await middle(page);
      const topic = topics(listed())[0]!;
      if (width === 1280) await page.locator(`[data-tema="${topic.id}"]`).click();
      else await page.locator(`[data-tema="${topic.id}"]`).evaluate((el: HTMLElement) => el.click()); // mobilon a témák a lista alatt vannak
      await expect(page).toHaveURL(/tema=/);
      await shown(page); // a találathoz felfelé görget, a fejléc megjelenik
      await expect.poll(async () => {
        const [card, head] = [await edges(page, '.list li:not([hidden])'), await edges(page, '.top')];
        return card.top >= Math.max(head.bottom, 0) && card.bottom <= 800;
      }).toBe(true);
    });

    test('billentyűzettel a fejléc linkje látható, a fókuszban lévő elemet a fejléc nem takarja', async ({ page }) => {
      await page.goto('/');
      await middle(page);
      await gone(page);
      const links = page.locator('.list h2 a');
      await links.nth(20).focus();
      for (let i = 0; i < 12; i++) {
        await page.keyboard.press('Shift+Tab');
        const covered = await page.evaluate(() => {
          const el = document.activeElement!.getBoundingClientRect();
          return el.bottom <= document.querySelector('.top')!.getBoundingClientRect().bottom;
        });
        expect(covered, `${i + 1}. visszalépés`).toBe(false);
      }
      await middle(page);
      await gone(page);
      await page.keyboard.press('Tab'); // billentyűzetes mód
      await middle(page);
      await gone(page);
      const before = await page.evaluate(() => scrollY);
      await page.locator('.top nav a').first().focus();
      await shown(page);
      expect(await page.evaluate(() => scrollY), 'a fejléc fókusza nem ugraszt a lapon').toBe(before);
      await by(page, 40);
      await shown(page);
    });
  });
}

test('látható fejlécnél az oldalsáv a fejléc alatt kezdődik', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1600 });
  await page.goto('/');
  await middle(page);
  await gone(page); // különben a két görgetés egy eseménybe olvadhat
  await by(page, -60);
  await shown(page);
  await expect.poll(async () => (await edges(page, '.side')).top - (await edges(page, '.top')).bottom).toBe(8);
});

test('a horgonyra ugrás célja a fejléc alatt áll', async ({ page }) => {
  await page.goto('/');
  await page.locator('.foot-mcp a').click(); // oldalon belülről jövet nincs beúszás, ami 12 px-t elvinne
  await expect(page).toHaveURL(/meres\/#mcp/);
  // A fejléc magasságát akkor is kihagyja, ha épp nem látszik: felfelé indulva nem takar rá.
  const height = await page.locator('.top').evaluate((el: HTMLElement) => el.offsetHeight);
  await expect.poll(async () => (await edges(page, '#mcp')).top).toBeGreaterThanOrEqual(height);
});

test('csökkentett mozgásnál a fejléc animáció nélkül vált', async ({ page }) => {
  await page.goto('/');
  const time = () => page.locator('.top').evaluate((el) => getComputedStyle(el).transitionDuration);
  expect(await time()).toBe('0.25s');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await time()).toBe('0s');
});

test('szűrés közben az újonnan megjelenő kártyák sem úsznak a fejléc fölé', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const topic = [...topics(listed())].sort((a, b) => b.items.length - a.items.length)[0]!;
  await page.goto(`/?tema=${topic.id}`);
  await page.locator('.list li:not([hidden])').nth(2).evaluate((el) => scrollTo({ top: el.getBoundingClientRect().top + scrollY, behavior: 'instant' }));
  await gone(page); // különben a két görgetés egy eseménybe olvadhat
  await by(page, -60);
  await shown(page);
  const { bottom } = await edges(page, '.top');
  const head = () => page.screenshot({ clip: { x: 0, y: 0, width: 1280, height: bottom }, animations: 'allow' });
  const before = await head();
  // Az áttűnést a vége előtt megállítja.
  await page.evaluate(() => {
    const start = document.startViewTransition.bind(document);
    document.startViewTransition = ((update: () => void) => {
      const t = start(update);
      t.ready.then(() => { for (const a of document.getAnimations()) if ((a.effect as KeyframeEffect).pseudoElement) { a.pause(); a.currentTime = 280; } Object.assign(window, { paused: true }); });
      return t;
    }) as typeof document.startViewTransition;
    document.documentElement.style.overflowAnchor = 'none'; // a beszúrt kártyák a fejléc alá kerülnek, görgetés nélkül
    const select = document.querySelector<HTMLSelectElement>('select[name=tema]')!;
    select.value = '';
    select.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.waitForFunction(() => (window as any).paused);
  // Az áttűnés képe élsimításban eltérhet az élő lapétól; a fejlécre úszó kártya szövege viszont sok ezer képpont.
  expect(await differing(page, before, await head())).toBeLessThan(200);
});

test.describe('JavaScript nélkül, 390 px', () => {
  test.use({ javaScriptEnabled: false, viewport: { width: 390, height: 800 } });

  test('a horgony célja a látszó fejléc alatt áll', async ({ page }) => {
    await page.goto('/meres/#mcp');
    await shown(page);
    const { bottom } = await edges(page, '.top');
    await expect.poll(async () => (await edges(page, '#mcp')).top).toBeGreaterThanOrEqual(bottom);
  });
});
