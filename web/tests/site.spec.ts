import { test, expect } from '@playwright/test';
import { listed, readCatalog, shownExample } from '../src/lib/catalog';

const items = listed();

test('keresés, megosztható címmel', async ({ page }) => {
  test.skip(items.length === 0, 'üres katalógus');
  await page.goto('/');
  const rows = page.locator('.list li:visible');
  await expect(rows).toHaveCount(Math.min(items.length, 25));
  await expect(page.locator('[data-count]')).toHaveText(String(items.length));
  const { entry } = items[0]!;
  await page.getByRole('searchbox', { name: 'Mit bíznál rá?' }).fill(entry.host.toUpperCase());
  await expect(rows.first()).toContainText(entry.displayName);
  await expect(page).toHaveURL(/q=/);
  await page.getByRole('searchbox').fill('nincs-ilyen-szolgaltatas');
  await expect(rows).toHaveCount(0);
  await page.getByRole('button', { name: 'Szűrők törlése' }).click();
  await expect(rows).toHaveCount(Math.min(items.length, 25));
  await expect(page.locator('[data-count]')).toHaveText(String(items.length));
});

test('JavaScript nélkül is teljes a lista, működésképtelen szűrő nélkül', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto('/');
  await expect(page.locator('.list li')).toHaveCount(items.length);
  await expect(page.locator('.filters')).toBeHidden();
  await context.close();
});

// A kiemelt 15 kérdés szövege és eszköze (az issue szerint). Az élő lista ettől eltérhet, ha egy eszköz eltűnik.
const EXAMPLES: Record<string, { question: string; tool: string }> = {
  'ablakarajanlat.hu': { question: 'Mennyibe kerül egy 120×150 centis műanyag ablak?', tool: 'get_price_estimate' },
  'arvero.hu': { question: 'Milyen árverések zárulnak ma?', tool: 'list_closing_today' },
  'cerano.hu': { question: 'Milyen zuhanykabin fér el egy 90×90 centis sarokban?', tool: 'find_by_space' },
  'idopontok.hu': { question: 'Melyik fodrásznál van szabad időpont a héten?', tool: 'get_availability' },
  'idosotthonmerleg.hu': { question: 'Milyen idősotthonok vannak Győrben?', tool: 'search_homes' },
  'igetar.hu': { question: 'Mi a mai napi ige?', tool: 'get_daily_verse' },
  'jogsimerleg.hu': { question: 'Melyik szegedi autósiskolának a legjobbak a vizsgaeredményei?', tool: 'search_schools' },
  'kzf.hu': { question: 'Mi jelent meg a legfrissebb Magyar Közlönyben?', tool: 'latest_issues' },
  'latido.wedding': { question: 'Mennyibe kerül egy esküvő 80 vendéggel?', tool: 'estimate_budget' },
  'megbizhatoszakik.hu': { question: 'Milyen szakmákban tudsz megbízható szakembert ajánlani?', tool: 'lefedettseg' },
  'promnet.hu': { question: 'Mennyi a nettója egy bruttó 600 ezer forintos bérnek?', tool: 'ber_szamitas' },
  'sanonavi.hu': { question: 'Melyik patika van most ügyeletben Pécsen?', tool: 'find_on_call' },
  'sulimerleg.hu': { question: 'Melyik debreceni középiskolában a legjobbak az érettségi eredmények?', tool: 'search_schools' },
  'szulnijo.hu': { question: 'Milyen szolgáltatásokra foglalhatok időpontot a Szülni Jónál?', tool: 'list_booking_services' },
  'traintrack.hu': { question: 'Melyik vonat késik most a legtöbbet?', tool: 'get_most_delayed_trains' },
};

test('példakérdés: a 15 kiemelt tétel katalógusban van, a sorok a listából és shownExample()-ből jönnek', async ({ page }) => {
  // Az issue szövege a katalógusban (a review állapotú tételekben is).
  const catalog = readCatalog();
  for (const [host, ex] of Object.entries(EXAMPLES)) {
    expect(catalog.find((e) => e.host === host)?.example, host).toEqual(ex);
  }
  // Elvárt sorok az élő mérésből: ha egy eszköz eltűnik, a sor nem jelenik meg, de a teszt nem bukik.
  const expected = items.flatMap(({ entry, measured }) => {
    const ex = shownExample(entry, measured);
    return ex ? [{ host: entry.host, question: ex.question }] : [];
  });
  await page.goto('/');
  await expect(page.getByText(/^Kérdezd meg:/)).toHaveCount(expected.length);
  for (const { host, question } of expected) {
    const row = page.locator('.list li', { has: page.locator(`a[href="/info/${host}/"]`) });
    const line = row.getByText(`Kérdezd meg: „${question}”`, { exact: true });
    await expect(line).toHaveCount(1);
    await expect(line.locator('a, button')).toHaveCount(0);
    expect(await row.getAttribute('data-text'), host).not.toContain(question);
  }
});

test('adatlap: a technikai rész alul, csukva', async ({ page }) => {
  test.skip(items.length === 0, 'üres katalógus');
  await page.goto('/');
  await page.locator(`.list h2 a[href="/info/${items[0]!.entry.host}/"]`).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(items[0]!.entry.displayName);
  await expect(page.getByRole('link', { name: /Hivatalos csatlakozási útmutató/ })).toHaveAttribute('href', items[0]!.entry.docsUrl);
  await expect(page.getByText('Szerver címe')).toBeHidden();
  await page.getByText('Technikai részletek').click();
  await expect(page.getByText('Szerver címe')).toBeVisible();
});

for (const width of [320, 390, 1280]) {
  test(`nincs vízszintes görgetés ${width} px szélességnél`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    const paths = ['/', '/meres/', '/bekuldes/', '/nincs-ilyen/', ...items.map((i) => `/info/${i.entry.host}/`)];
    for (const path of paths) {
      await page.goto(path);
      await page.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), path).toBeLessThanOrEqual(0);
    }
  });
}

test('adatlapok címe: név + „MCP szerver”, mindegyik egyedi', async ({ page }) => {
  const titles: string[] = [];
  for (const { entry } of items) {
    await page.goto(`/info/${entry.host}/`);
    await expect(page).toHaveTitle(`${entry.displayName} MCP szerver · mcplist.hu`);
    titles.push(await page.title());
  }
  expect(new Set(titles).size).toBe(items.length);
});
