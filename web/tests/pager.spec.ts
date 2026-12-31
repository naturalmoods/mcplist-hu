import { test, expect, type Page } from '@playwright/test';
import { listed, topics } from '../src/lib/catalog';

const PER_PAGE = 25;
const items = listed();
const pages = Math.ceil(items.length / PER_PAGE);
test.skip(pages < 2, 'egy oldalra kiférő katalógus');

const rows = (page: Page) => page.locator('.list li:visible');
const link = (page: Page, n: number) => page.getByRole('navigation', { name: 'Oldalak' }).getByRole('link', { name: `${n}. oldal`, exact: true });
const names = (page: Page) => rows(page).locator('h2').allInnerTexts();
const total = (page: Page) => expect(page.locator('[data-count]')).toHaveText(String(items.length));

test('oldalanként 25 tétel, végignézve minden tétel pontosan egyszer, a darabszám az összes', async ({ page }) => {
  await page.goto('/');
  const seen: string[] = [];
  for (let n = 1; n <= pages; n++) {
    if (n > 1) await link(page, n).click();
    await expect(link(page, n)).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('.pager [aria-current]')).toHaveCount(1);
    await expect(rows(page)).toHaveCount(n < pages ? PER_PAGE : items.length - PER_PAGE * (pages - 1));
    await total(page);
    await expect(page.locator('.themes button span')).toHaveText(topics(items).map((t) => String(t.items.length)));
    seen.push(...await names(page));
  }
  expect(seen.sort()).toEqual(items.map((i) => i.entry.displayName).sort());
});

test('az oldal a címben marad, újratöltve ugyanaz, a Vissza az előzőre visz', async ({ page }) => {
  await page.goto('/');
  const first = await names(page);
  await link(page, 2).click();
  await expect(page).toHaveURL(/\?oldal=2$/);
  const second = await names(page);
  expect(second).not.toEqual(first);
  await page.reload();
  await expect(link(page, 2)).toHaveAttribute('aria-current', 'page');
  expect(await names(page)).toEqual(second);
  await page.goBack();
  await expect(page).not.toHaveURL(/oldal/);
  await expect(link(page, 1)).toHaveAttribute('aria-current', 'page');
  expect(await names(page)).toEqual(first);
  await page.goForward();
  await expect(link(page, 2)).toHaveAttribute('aria-current', 'page');
});

test('a Vissza oda görget vissza, ahonnan lapoztak', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));
  await page.locator('.pager').evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const before = await page.evaluate(() => scrollY);
  await link(page, 2).click();
  await expect(page.locator('.list-head')).toBeInViewport();
  await page.goBack();
  await expect(link(page, 1)).toHaveAttribute('aria-current', 'page');
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(before);
});

for (const [value, expected] of [['999', pages], ['0', 1], ['-3', 1], ['1.7', 1], ['abc', 1], ['Infinity', pages]] as const) {
  test(`nem létező oldalszám (${value}) is érvényes oldalt ad`, async ({ page }) => {
    await page.goto(`/?oldal=${value}`);
    await expect(link(page, expected)).toHaveAttribute('aria-current', 'page');
    expect(await rows(page).count()).toBeGreaterThan(0);
    await expect(page).toHaveURL(expected > 1 ? new RegExp(`oldal=${expected}$`) : /\/$/);
  });
}

test('keresés, szűrés és rendezés után az első oldal látszik, kevés találatnál nincs lapozó', async ({ page }) => {
  const small = topics(items).find((t) => t.items.length <= PER_PAGE)!;
  for (const act of [
    () => page.getByLabel('Sorrend').selectOption('nev'),
    () => page.getByLabel('Mit bíznál rá?').fill('a'),
    () => page.getByRole('combobox', { name: 'Téma', exact: true }).selectOption(small.id),
  ]) {
    await page.goto('/?oldal=2');
    await expect(link(page, 2)).toHaveAttribute('aria-current', 'page');
    await act();
    await expect(page).not.toHaveURL(/oldal/);
    await expect(page.locator('.pager [aria-current]')).toHaveText('1');
  }
  await expect(page.locator('.pager')).toBeHidden();
  await expect(rows(page)).toHaveCount(small.items.length);
});

for (const width of [320, 390, 1280]) {
  test(`billentyűzettel lapozva a lista eleje látszik, a Tab onnan megy tovább, nincs vízszintes görgetés (${width} px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/');
    // A beúszás még eltolja a listát, a görgetés ahhoz mérne.
    await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));
    await link(page, 2).focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/oldal=2/);
    await expect(page.locator('.list-head')).toBeInViewport({ ratio: 1 });
    await expect(page.locator('.list-head')).toHaveCSS('outline-style', 'solid');
    await expect(rows(page).first().locator('h2')).toBeInViewport();
    const covered = () => page.evaluate(() => document.querySelector('.list-head')!.getBoundingClientRect().top < document.querySelector('.top')!.getBoundingClientRect().bottom);
    await expect.poll(covered).toBe(false);
    await page.keyboard.press('Tab');
    await expect(page.getByLabel('Sorrend')).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

test('nyomtatásban minden tétel látszik', async ({ page }) => {
  await page.goto('/?oldal=2');
  await expect(link(page, 2)).toHaveAttribute('aria-current', 'page');
  await page.emulateMedia({ media: 'print' });
  await expect(rows(page)).toHaveCount(items.length);
});

test('a böngésző által visszaállított mezőérték nem dobja el a cím oldalszámát', async ({ page }) => {
  // A visszaállítást a HTML-be előre beírt választás utánozza.
  await page.route('**/?rend=nev&oldal=2', async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, body: (await response.text()).replace('<option value="nev"', '<option value="nev" selected') });
  });
  await page.goto('/?rend=nev&oldal=2');
  await expect(link(page, 2)).toHaveAttribute('aria-current', 'page');
  await expect(page).toHaveURL(/oldal=2$/);
});

test('JavaScript nélkül minden tétel látszik, lapozó nincs', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto('/');
  await expect(rows(page)).toHaveCount(items.length);
  await expect(page.locator('.pager')).toBeHidden();
  await context.close();
});
