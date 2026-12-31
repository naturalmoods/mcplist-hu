import { test, expect, type Page } from '@playwright/test';
import { listed } from '../src/lib/catalog';
import { CONVERSATIONS } from '../src/data/conversations';

// A valódi katalógusból bármelyik tétel kieshet; a lap csak a publikáltakét mutatja.
const talks = CONVERSATIONS.flatMap((c) => listed().filter((i) => i.entry.host === c.host).map((i) => ({ ...c, name: i.entry.displayName })));
test.skip(talks.length < 2, 'legalább két publikált beszélgetés kell');

/** A véletlen választás helyett az i. beszélgetés jön. */
const pick = (page: Page, i: number) => page.addInitScript((r) => { Math.random = () => r; }, (i + 0.5) / talks.length);

async function shows(page: Page, i: number) {
  const { question, answer, date, note, name, host } = talks[i]!;
  const turn = page.locator('.turn:visible');
  await expect(turn).toHaveCount(1);
  await expect(turn.locator('.you')).toHaveText(`Te: ${question}`);
  // A „Te:” és az átvezető csak a képernyőolvasónak szól.
  await expect(turn.locator('.from')).toHaveText(`Claude válaszol, ezen a kapcsolaton át: ${name}`);
  for (const hidden of await turn.locator('.sr').all()) expect((await hidden.boundingBox())!.width).toBeLessThanOrEqual(1);
  await expect(turn.locator('.sr')).toHaveCount(2);
  await expect(turn.getByText(answer, { exact: true })).toBeVisible();
  await expect(turn.locator('.source')).toContainText(`A választ ${date} kértük le`);
  if (note) await expect(turn.locator('.source')).toContainText(note);
  await expect(turn.getByRole('link', { name })).toHaveAttribute('href', `/info/${host}/`);
}

test('kattintás nélkül látszik, nem csukható be, és betöltésenként más jöhet, egyszerre pontosan egy', async ({ page }) => {
  for (const [i] of talks.entries()) {
    await pick(page, i);
    await page.goto('/');
    await shows(page, i);
    await expect(page.locator('details .turn, details.dialogue')).toHaveCount(0);
  }
});

test('valódi véletlennel is többféle jelenik meg', async ({ page }) => {
  const seen = new Set<string>();
  for (let n = 0; n < 20 && seen.size < 2; n++) {
    await page.goto('/');
    seen.add(await page.locator('.turn:visible .you').innerText());
  }
  expect(seen.size).toBeGreaterThan(1);
});

test('nincs gomb és beviteli mező, a rejtett beszélgetés nem foglal helyet, a választás nem tol el semmit', async ({ page }) => {
  await page.addInitScript(() => {
    (window as any).shift = 0;
    new PerformanceObserver((list) => { for (const e of list.getEntries() as (PerformanceEntry & { value: number })[]) (window as any).shift += e.value; }).observe({ type: 'layout-shift', buffered: true });
  });
  for (const [i] of talks.entries()) {
    await pick(page, i);
    await page.goto('/');
    await expect(page.locator('.talk :is(button, input, textarea)')).toHaveCount(0);
    // A kártya a látható beszélgetéshez méretezett: alatta csak a belső margó és a keret marad.
    const gap = await page.locator('.talk').evaluate((el) => el.getBoundingClientRect().bottom - el.querySelector('.turn.on')!.getBoundingClientRect().bottom);
    expect(gap).toBeLessThan(20);
    expect(await page.evaluate(() => (window as any).shift)).toBeLessThan(0.02);
  }
  // A rejtettek sem képernyőolvasóval, sem billentyűzettel nem érhetők el.
  await expect(page.locator('.talk').getByRole('link')).toHaveCount(1);
});

test('JavaScript nélkül az első látszik', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto('/');
  await shows(page, 0);
  await context.close();
});

for (const width of [320, 390, 1024, 1280]) test(`a beszélgetés és a beküldés helye ${width} px-en`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await page.goto('/');
  const box = async (s: string) => (await page.locator(s).boundingBox())!;
  const [talk, add, intro, examples, list] = [await box('.talk'), await box('.add'), await box('.intro'), await box('.examples'), await box('.list')];
  // Mindkét elrendezésben a beszélgetés az oldalsáv első eleme, a témák fölött.
  await expect(page.locator('.side > :first-child')).toHaveClass('talk');
  expect(talk.y + talk.height).toBeLessThanOrEqual((await box('.themes')).y);
  if (width >= 1024) {
    expect(add.x).toBeGreaterThan(intro.x + intro.width);
    expect(add.y + add.height).toBeLessThanOrEqual(list.y);
    expect(talk.x).toBeGreaterThan(list.x + list.width);
  } else {
    expect(add.y).toBeGreaterThanOrEqual(examples.y + examples.height);
    expect(list.y).toBeGreaterThanOrEqual(add.y + add.height);
    expect(talk.y).toBeGreaterThanOrEqual(list.y + list.height);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});
