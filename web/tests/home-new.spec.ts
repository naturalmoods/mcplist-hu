import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { newestHosts, type Entry } from '../src/lib/catalog';

// Az „Új” felirat az igazi katalóguson, állított órával. A látogató időzónája szándékosan nem a budapesti.
test.use({ timezoneId: 'America/Los_Angeles' });

const entries: Entry[] = JSON.parse(readFileSync('src/data/catalog.json', 'utf8')).entries;
const hosts = [...newestHosts(entries)].sort();
const published = entries.find((e) => e.host === hosts[0])!.publishedAt!;
const day14 = new Date(Date.parse(published) + 14 * 864e5).toISOString().slice(0, 10);

const rows = (page: Page) => page.locator('.list li h2 a').evaluateAll((links) => links.map((a) => a.getAttribute('href')));
const labelled = (page: Page) => page.locator('.list li:has(.new)').evaluateAll((lis) => lis
  .filter((li) => getComputedStyle(li.querySelector('.new')!).visibility === 'visible')
  .map((li) => li.querySelector('h2 a')!.getAttribute('href')!.split('/')[2]).sort());

// 21:30 UTC Budapesten télen-nyáron még ugyanaz a nap, 23:30 UTC már a következő.
test('a 14. napon még látszik, a 15. napon már nem, a sorrend ugyanaz', async ({ page }) => {
  await page.clock.setFixedTime(`${day14}T21:30:00Z`);
  await page.goto('/');
  expect(await labelled(page)).toEqual(hosts);
  const order = await rows(page);
  await page.clock.setFixedTime(`${day14}T23:30:00Z`);
  await page.reload();
  expect(await labelled(page)).toEqual([]);
  expect(await rows(page)).toEqual(order);
});

test('rendezés, keresés és lapozás után is ugyanazon a tételen marad, a képernyőolvasó is olvassa', async ({ page }) => {
  await page.clock.setFixedTime(`${published}T12:00:00Z`);
  await page.goto('/?rend=nev');
  expect(await labelled(page)).toEqual(hosts);
  const card = page.locator(`.list li:has(a[href="/info/${hosts[0]}/"])`);
  await page.getByLabel('Mit bíznál rá?').fill(hosts[0]!);
  await expect(card.locator('.new')).toBeVisible();
  await expect(card).toMatchAriaSnapshot('- paragraph: /Új$/');
  await page.getByLabel('Mit bíznál rá?').fill('');
  await page.getByLabel('Sorrend').selectOption('');
  expect(await labelled(page)).toEqual(hosts);
  const second = page.getByRole('link', { name: '2. oldal' });
  if (await second.count()) {
    await second.click();
    await page.getByRole('link', { name: '1. oldal' }).click();
    expect(await labelled(page)).toEqual(hosts);
  }
});

test('JavaScript nélkül nem látszik', async ({ browser, baseURL }) => {
  const page = await browser.newPage({ javaScriptEnabled: false, baseURL });
  await page.goto('/');
  await expect(page.locator('.new')).toHaveCount(hosts.length);
  expect(await labelled(page)).toEqual([]);
  await page.close();
});
