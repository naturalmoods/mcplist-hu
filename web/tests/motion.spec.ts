import { expect, test, type Page } from '@playwright/test';
import { listed, topics } from '../src/lib/catalog';

const items = listed();
const [first, second] = topics(items);
test.skip(!second, 'legalább két téma kell');

/** Számolja az oldalon indított átmeneteket. */
const countTransitions = (page: Page) => page.addInitScript(() => {
  const start = document.startViewTransition.bind(document);
  Object.assign(window, { started: 0 });
  document.startViewTransition = ((update: () => void) => { (window as any).started++; return start(update); }) as typeof document.startViewTransition;
});
const started = (page: Page) => page.evaluate(() => (window as any).started);

test('a szűrés animált, gyors egymás utáni választásnál is az utolsó állapot marad', async ({ page }) => {
  await countTransitions(page);
  await page.goto('/');
  await page.evaluate((ids) => { for (const id of ids) document.querySelector<HTMLElement>(`[data-tema="${id}"]`)!.click(); }, [first!.id, second!.id]);
  await expect(page.locator('.list li:visible')).toHaveCount(second!.items.length);
  await expect(page.locator('.list')).not.toHaveClass(/moving/);
  expect(await started(page)).toBe(2);
  await page.getByLabel('Mit bíznál rá?').fill('nincs-ilyen-szolgaltatas');
  await expect(page.locator('.list li:visible')).toHaveCount(0);
  expect(await started(page), 'gépelésnél nincs átmenet').toBe(2);
});

test('csökkentett mozgásnál a szűrés animáció nélkül működik', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await countTransitions(page);
  await page.goto('/');
  await page.locator(`[data-tema="${first!.id}"]`).click();
  await expect(page.locator('.list li:visible')).toHaveCount(first!.items.length);
  expect(await started(page)).toBe(0);
});

test('oldalváltáskor a név a kártyáról az adatlap címébe úszik', async ({ page }) => {
  await page.addInitScript(() => addEventListener('pagereveal', (e) => {
    const t = (e as PageRevealEvent).viewTransition;
    t?.ready.then(() => { (window as any).groups = document.getAnimations().map((a) => (a.effect as KeyframeEffect).pseudoElement); });
  }));
  await page.goto('/');
  const { host } = items[0]!.entry;
  await page.locator(`.list h2 a[href="/info/${host}/"]`).click();
  await expect(page.locator('h1')).toHaveText(items[0]!.entry.displayName);
  await expect.poll(() => page.evaluate(() => (window as any).groups)).toContain(`::view-transition-group(nev-${host})`);
});

test('első érkezéskor beúszik a tartalom, oldalon belül és csökkentett mozgásnál nem', async ({ page }) => {
  const arriving = () => page.evaluate(() => document.getAnimations().filter((a) => (a as CSSAnimation).animationName === 'arrive').length);
  await page.addInitScript(() => addEventListener('animationstart', (e) => { if (e.animationName === 'arrive') (window as any).arrived = true; }, true));
  const arrived = () => page.evaluate(() => (window as any).arrived === true);
  await page.goto('/');
  await expect.poll(arrived).toBe(true);
  await expect.poll(arriving).toBe(0);
  await page.locator('.top nav a').first().click();
  await expect(page).toHaveURL(/meres/);
  await page.waitForLoadState('load');
  expect(await arriving()).toBe(0);
  expect(await arrived()).toBe(false);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  expect(await arriving()).toBe(0);
});
