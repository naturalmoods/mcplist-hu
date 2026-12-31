import { test, expect } from '@playwright/test';
import { listed, shownExample, topics } from '../src/lib/catalog';

const rows = (page: import('@playwright/test').Page) => page.locator('.list li:visible');

test('a három példa után van találat, a várt szolgáltatás is köztük van', async ({ page }) => {
  for (const [example, host] of [['számlázás', null], ['vonatkésés', 'TrainTrack'], ['ügyeletes patika', 'SanoNavi']] as const) {
    await page.goto('/');
    await page.getByRole('button', { name: example, exact: true }).click();
    await expect(page).toHaveURL(/q=/); // az animált szűrés egy képkockával később frissít
    const n = await rows(page).count();
    expect(n).toBeGreaterThan(0);
    await expect(page.getByRole('status')).toContainText(`${n} szolgáltatás`);
    if (host) await expect(rows(page).locator('h2', { hasText: host })).toHaveCount(1);
  }
});

test('példára kattintva a téma- és a fiókszűrő kikapcsol, a cím q értéke a példa, és újratöltve ugyanaz a lista', async ({ page }) => {
  const topic = topics(listed())[0]!.id;
  await page.goto(`/?fiok=nelkul&tema=${topic}`);
  await expect(page.getByRole('combobox', { name: 'Téma', exact: true })).toHaveValue(topic);
  await expect(page.getByRole('checkbox', { name: 'Regisztráció nélkül', exact: true })).toBeChecked();
  await page.getByRole('button', { name: 'ügyeletes patika', exact: true }).click();
  await expect(page.getByRole('checkbox', { name: 'Regisztráció nélkül', exact: true })).not.toBeChecked();
  const url = new URL(page.url());
  expect(url.searchParams.get('q')).toBe('ügyeletes patika');
  expect(url.searchParams.has('fiok')).toBe(false);
  expect(url.searchParams.has('tema')).toBe(false);
  const shown = await rows(page).allInnerTexts();
  expect(shown.length).toBeGreaterThan(0);
  await page.reload();
  await expect(page.getByLabel('Mit bíznál rá?')).toHaveValue('ügyeletes patika');
  expect(await rows(page).allInnerTexts()).toEqual(shown);
});

test('a példák valódi gombok, billentyűzettel elérhetők, a fókusz látszik és a cél elég nagy', async ({ page }) => {
  await page.goto('/');
  const button = page.getByRole('button', { name: 'számlázás', exact: true });
  expect(await button.evaluate((b) => (b as HTMLButtonElement).type)).toBe('button');
  expect(await button.boundingBox().then((b) => b!.height)).toBeGreaterThanOrEqual(44);
  await page.getByLabel('Mit bíznál rá?').focus();
  // Téma, Regisztráció nélkül, Keresés, utána az első példa.
  for (let i = 0; i < 4; i++) await page.keyboard.press('Tab');
  await expect(button).toBeFocused();
  expect(await button.evaluate((b) => getComputedStyle(b).outlineStyle)).not.toBe('none');
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Mit bíznál rá?')).toHaveValue('számlázás');
});

test('a kulcsszavak nem jelennek meg látható szövegként', async ({ page }) => {
  await page.goto('/');
  const traintrack = await rows(page).filter({ hasText: 'TrainTrack' }).innerText();
  expect(traintrack).not.toContain('késik a vonat');
  expect(traintrack).not.toContain('vonatkésés');
});

test('minden kulcsszó hiányzik a saját sorából és adatlapjáról, ha nem szerepel már látható szövegként', async ({ page }) => {
  // Minden lap egyszer töltődik be: kulcsszavanként újratöltve a teszt kifutna az időből.
  const checks = listed().map(({ entry, measured }) => {
    const shown = [entry.displayName, entry.host, entry.description, entry.category,
      ...measured.tools.filter((t) => !t.removedAt).flatMap((t) => [t.name, t.description ?? ''])].join(' ').toLowerCase();
    // A példakérdés a sorban mentesít; az adatlapon a másolható értékek (szervercím, kérdés) látható szövegek.
    const question = shownExample(entry, measured)?.question.toLowerCase() ?? '';
    const sheet = (entry.keywords ?? []).map((k) => k.toLowerCase()).filter((k) => !shown.includes(k));
    return { host: entry.host, sheet, row: sheet.filter((k) => !question.includes(k)) };
  });
  await page.goto('/');
  for (const { host, row } of checks.filter((c) => c.row.length)) {
    const text = (await page.locator('.list li').filter({ has: page.locator(`h2 a[href="/info/${host}/"]`) }).innerText()).toLowerCase();
    for (const k of row) expect(text, `${host} sor`).not.toContain(k);
  }
  for (const { host, sheet } of checks.filter((c) => c.sheet.length)) {
    await page.goto(`/info/${host}/`);
    // textContent: a csukott technikai rész szövege is benne van.
    const text = (await page.locator('main').evaluate((main) => { main.querySelectorAll('.try .value').forEach((v) => v.remove()); return main.textContent!; })).toLowerCase();
    for (const k of sheet) expect(text, `${host} adatlap`).not.toContain(k);
  }
});

test('üres találatnál az ismétlődő webmcp.hu-s mondat eltűnik, a link marad, a szűrő törlésekor visszajön', async ({ page }) => {
  await page.goto('/?q=nincs-ilyen-szolgaltatas');
  await expect(page.locator('[data-empty]')).toBeVisible();
  await expect(page.locator('.sister p').first()).toBeHidden();
  await expect(page.locator('.sister').getByRole('link', { name: /Mi a különbség/ })).toBeVisible();
  await page.getByRole('button', { name: 'Szűrők törlése' }).click();
  await expect(page.locator('.sister p').first()).toBeVisible();
});

test('390 × 844-ben példa után az első találat címe a képernyőn van', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  // A gomb a képernyő alján van, így a találat a hajtás alatt kezdődik.
  await page.getByRole('button', { name: 'vonatkésés', exact: true }).evaluate((b) => b.scrollIntoView({ block: 'end' }));
  await page.getByRole('button', { name: 'vonatkésés', exact: true }).click();
  await expect(page).toHaveURL(/q=/);
  const box = await rows(page).first().locator('h2').boundingBox();
  expect(box).not.toBeNull();
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.y + box!.height).toBeLessThanOrEqual(844);
});

test('ha a találat már látszik, a példa kattintása nem görget', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.goto('/');
  await page.getByRole('button', { name: 'számlázás', exact: true }).evaluate((b) => (b as HTMLButtonElement).click());
  await expect(page).toHaveURL(/q=/);
  const box = await rows(page).first().boundingBox();
  expect(box!.y + box!.height).toBeLessThanOrEqual(1000);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test('a példák a keresősáv alatt, a lista előtt állnak', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const box = async (name: string) => (await page.locator(name).boundingBox())!;
  const search = await page.getByLabel('Mit bíznál rá?').boundingBox();
  const examples = await box('.examples');
  const bar = await box('.bar');
  const list = await box('.list');
  expect(search!.y).toBeGreaterThanOrEqual(bar.y);
  expect(bar.y + bar.height).toBeLessThanOrEqual(examples.y);
  expect(examples.y + examples.height).toBeLessThanOrEqual(list.y);
});

test('390 × 844-ben a keresőmező görgetés nélkül látszik', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const box = await page.getByLabel('Mit bíznál rá?').boundingBox();
  expect(box).not.toBeNull();
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.y + box!.height).toBeLessThanOrEqual(844);
});

for (const width of [320, 390, 1280]) {
  test(`${width} pxen nincs vízszintes görgetés a kereső mellett`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/');
    const widths = await page.evaluate(() => ({ page: document.documentElement.scrollWidth, window: window.innerWidth }));
    expect(widths.page).toBeLessThanOrEqual(widths.window);
  });
}

test.describe('JavaScript nélkül', () => {
  test.use({ javaScriptEnabled: false });

  test('a teljes lista látszik, a kereső és a példák nem', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'számlázás', exact: true })).toBeHidden();
    await expect(page.locator('form.filters')).toBeHidden();
    const all = page.locator('.list li');
    expect(await all.count()).toBeGreaterThan(0);
    await expect(rows(page)).toHaveCount(await all.count());
  });
});
