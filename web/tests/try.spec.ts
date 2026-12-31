import { test, expect } from '@playwright/test';
import { accountNeed, listed, shownExample } from '../src/lib/catalog';

// „Próbáld ki most” az adatlapon. A nem látható eseteket kitalált adaton a fixtures.spec.ts nézi.
const items = listed();
const tryable = items.flatMap(({ entry, measured, level }) => {
  const example = shownExample(entry, measured);
  return level === 'protocol-verified' && accountNeed({ entry, level }) === 'none' && entry.endpointUrl && example ? [{ host: entry.host, url: entry.endpointUrl, question: example.question }] : [];
});

test('csak a kipróbálható tételek adatlapján látszik', async ({ page }) => {
  for (const { entry } of items) {
    await page.goto(`/info/${entry.host}/`);
    await expect(page.getByRole('heading', { name: 'Próbáld ki most' }), entry.host).toHaveCount(tryable.some((t) => t.host === entry.host) ? 1 : 0);
  }
});

test('a gombok pontosan a címet és a kérdést másolják, visszajelzéssel', async ({ page, context }) => {
  test.skip(tryable.length === 0, 'nincs kipróbálható tétel');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const { host, url, question } = tryable[0]!;
  await page.goto(`/info/${host}/`);
  for (const [name, text] of [['Cím másolása', url], ['Kérdés másolása', question]] as const) {
    const step = page.locator('.try li', { has: page.getByRole('button', { name }) });
    await step.getByRole('button').click();
    await expect(step.getByRole('status')).toHaveText('Kimásolva.');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(text);
  }
});

test('elutasított másolásnál hibaüzenet', async ({ page }) => {
  test.skip(tryable.length === 0, 'nincs kipróbálható tétel');
  await page.addInitScript(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('NotAllowedError')); });
  await page.goto(`/info/${tryable[0]!.host}/`);
  await page.getByRole('button', { name: 'Cím másolása' }).click();
  await expect(page.locator('.try [role="status"]').first()).toContainText('Nem sikerült a másolás');
});

test('JavaScript nélkül a cím és a kérdés olvasható, gomb nincs', async ({ browser }) => {
  test.skip(tryable.length === 0, 'nincs kipróbálható tétel');
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  const { host, url, question } = tryable[0]!;
  await page.goto(`/info/${host}/`);
  await expect(page.locator('.try .value')).toHaveText([url, question]);
  await expect(page.locator('.try button')).toHaveCount(2);
  await expect(page.locator('.try button:visible')).toHaveCount(0);
  await context.close();
});
