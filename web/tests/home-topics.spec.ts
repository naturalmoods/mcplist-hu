import { test, expect } from '@playwright/test';
import { existsSync } from 'node:fs';
import { accountNeed, listed, topics } from '../src/lib/catalog';

const items = listed();
const sections = topics(items);
const isFree = (i: (typeof items)[number]) => accountNeed(i) === 'none';
const free = items.filter(isFree);
const names = (list: typeof items) => list.map((i) => i.entry.displayName);
test.skip(items.length === 0, 'üres katalógus');

test('minden tétel egyszer szerepel, elöl a fiók nélküliek, a sorrend név szerintire váltható', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.list h2')).toHaveText(names([...free, ...items.filter((i) => !isFree(i))]));
  await page.getByLabel('Sorrend').selectOption('nev');
  await expect(page.locator('.list h2')).toHaveText(names(items));
  await expect(page).toHaveURL(/rend=nev/);
  await page.reload();
  await expect(page.locator('.list h2')).toHaveText(names(items));
  await page.getByLabel('Sorrend').selectOption('');
  await expect(page.locator('.list h2')).toHaveText(names([...free, ...items.filter((i) => !isFree(i))]));
});

test('a téma a sávban és az oldalsávban is szűr, együtt mozognak, a címben megmaradnak', async ({ page }) => {
  await page.goto('/');
  const select = page.getByRole('combobox', { name: 'Téma', exact: true });
  await expect(select.locator('option')).toHaveText(['Minden téma', ...sections.map((t) => t.name)]);
  await expect(page.locator('.themes button span')).toHaveText(sections.map((t) => String(t.items.length)));
  const rows = page.locator('.list li:visible');
  for (const t of sections) {
    await select.selectOption(t.id);
    await expect(rows).toHaveCount(t.items.length);
    await expect(page.locator('.themes [aria-pressed="true"]')).toHaveText(`${t.name} ${t.items.length}`);
  }
  const last = sections.at(-1)!;
  const chip = page.locator(`[data-tema="${last.id}"]`);
  await page.reload();
  await expect(rows).toHaveCount(last.items.length);
  await chip.click();
  await expect(select).toHaveValue('');
  await expect(rows).toHaveCount(Math.min(items.length, 25));
  await expect(page.locator('[data-count]')).toHaveText(String(items.length));
  await chip.click();
  await expect(select).toHaveValue(last.id);
});

const NEEDS = [['none', 'Regisztráció nélkül'], ['required', 'Csak regisztrációval']] as const;
for (const width of [390, 1280]) {
  test(`csak ikon jelzi, kell-e fiók, a név sorában, felirattal a felolvasónak és egérnek (${width} px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/');
    const icons = [];
    for (const [need, label] of NEEDS) {
      const card = page.locator(`.list li[data-account="${need}"]`).first();
      const icon = card.getByRole('img', { name: label, exact: true });
      await expect(icon).toHaveText('');
      await expect(icon.locator('svg')).toBeVisible();
      await expect(icon).toHaveAttribute('title', label);
      icons.push(await icon.locator('use').getAttribute('href'));
      const [box, name] = [(await icon.boundingBox())!, (await card.locator('h2').boundingBox())!];
      expect(box.y).toBeLessThan(name.y + name.height);
      expect(box.y + box.height).toBeGreaterThan(name.y);
    }
    // Nem csak színben különböznek.
    expect(new Set(icons).size).toBe(2);
    // Egérrel az ikon van felül, nem a kártyát fedő link (a hover különben elakad), a kattintás mégis a kártyát nyitja.
    const card = page.locator('.list li[data-account]').first();
    const href = (await card.locator('h2 a').getAttribute('href'))!;
    await card.getByRole('img').hover({ timeout: 5000 });
    await card.getByRole('img').click();
    await expect(page).toHaveURL(href);
  });
}

test('minden ismert regisztrációs igénynél van ikon, ismeretlennél nincs jelölés', async ({ page }) => {
  await page.goto('/');
  for (const [need, label] of NEEDS) {
    const expected = items.filter((i) => accountNeed(i) === need).length;
    const icons = page.locator(`.list li[data-account="${need}"] .need`);
    await expect(icons).toHaveText(Array(expected).fill(''));
    await expect(page.locator(`.list li[data-account="${need}"] .need[aria-label="${label}"][title="${label}"]`)).toHaveCount(expected);
  }
  await expect(page.locator('.list .need')).toHaveCount(items.filter((i) => accountNeed(i)).length);
  // Minden hivatkozott ikon benne van a lapban.
  expect(await page.evaluate(() => [...document.querySelectorAll('use')].filter((u) => !document.querySelector(u.getAttribute('href')!)).length)).toBe(0);
  // Használatlan ikon nincs a lapban.
  expect(await page.evaluate(() => [...document.querySelectorAll('symbol')].filter((s) => !document.querySelector(`use[href="#${s.id}"]`)).map((s) => s.id))).toEqual([]);
});

test('minden kártyán logó van, ha nincs, a téma ikonja, és a kép a saját oldalról jön', async ({ page }) => {
  await page.goto('/');
  for (const { entry } of items) {
    const logo = page.locator('.list li', { has: page.locator(`a[href="/info/${entry.host}/"]`) }).locator('.logo');
    const src = `/site-icons/${entry.host}.png`;
    if (existsSync(`public${src}`)) {
      await expect(logo.locator('img')).toHaveAttribute('src', src);
      expect((await page.request.get(src)).ok(), src).toBe(true);
    } else await expect(logo.locator('svg')).toHaveCount(1);
  }
});

test('a fiókszűrő csak a fiók nélkülieket hagyja meg, a címben megmarad, a darabszámok követik', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('checkbox', { name: 'Regisztráció nélkül', exact: true }).check();
  const rows = page.locator('.list li:visible');
  await expect(rows).toHaveCount(free.length);
  await expect(page).toHaveURL(/fiok=nelkul/);
  await page.reload();
  await expect(rows).toHaveCount(free.length);
  const left = sections.filter((t) => t.items.some(isFree));
  await expect(page.locator('.themes button:visible')).toHaveText(left.map((t) => `${t.name} ${t.items.filter(isFree).length}`));
});

test('JavaScript nélkül nincs működésképtelen szűrő, a beküldés látszik', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto('/');
  for (const part of ['.filters', '.themes', '.sort']) await expect(page.locator(part)).toBeHidden();
  await expect(page.locator('.list li:visible')).toHaveCount(items.length);
  await expect(page.getByRole('button', { name: 'Beküldöm' })).toBeVisible();
  await context.close();
});

test('a főoldali beküldő űrlap ugyanazt küldi, mint a beküldés oldal', async ({ page }) => {
  const fields = async (path: string) => {
    await page.goto(path);
    return page.locator('form[action="/bekuldes"]').evaluate((f: HTMLFormElement) => [f.method, ...[...f.elements].map((e) => String(e.getAttribute('name'))).sort()]);
  };
  expect(await fields('/')).toEqual(await fields('/bekuldes/'));
});

test('ismeretlen téma a teljes listát adja, visszalépéskor a szűrő a címet követi, a régi kategoria eltűnik', async ({ page }) => {
  await page.goto('/?kategoria=Marketing&tema=nincs-ilyen');
  await expect(page).not.toHaveURL(/kategoria|tema/);
  await page.evaluate(() => { location.hash = 'tartalom'; });
  await page.getByRole('checkbox', { name: 'Regisztráció nélkül', exact: true }).check();
  await page.goBack();
  await expect(page).not.toHaveURL(/fiok/);
  await expect(page.getByRole('checkbox', { name: 'Regisztráció nélkül', exact: true })).not.toBeChecked();
  await expect(page.locator('.list li:visible')).toHaveCount(Math.min(items.length, 25));
  await expect(page.locator('[data-count]')).toHaveText(String(items.length));
});

test('a szűrők törlése a sorrendet meghagyja, az eltűnő témagomb nem viszi el a fókuszt', async ({ page }) => {
  await page.goto('/?rend=nev&q=nincs-ilyen-szolgaltatas');
  await page.getByRole('button', { name: 'Szűrők törlése' }).click();
  await expect(page).toHaveURL(/\?rend=nev$/);
  await expect(page.locator('.list li:visible')).toHaveCount(Math.min(items.length, 25));
  await expect(page.locator('[data-count]')).toHaveText(String(items.length));
  await page.goto(`/?tema=${sections[0]!.id}&q=nincs-ilyen-szolgaltatas`);
  await page.locator('.themes [aria-pressed="true"]').press('Enter');
  await expect(page.getByLabel('Mit bíznál rá?')).toBeFocused();
});

test('a főoldalról küldött cím hiba után a beküldés oldalon megmarad', async ({ page }) => {
  await page.route('**/bekuldes', (route) => route.request().method() === 'POST' ? route.fulfill({ status: 303, headers: { location: '/bekuldes/#hibas-cim' } }) : route.continue());
  await page.goto('/');
  await page.locator('#oldal').fill('rossz cim');
  await page.getByRole('button', { name: 'Beküldöm' }).click();
  await page.waitForURL(/bekuldes/);
  await expect(page.locator('#oldal')).toHaveValue('rossz cim');
});

test('görgetéskor az oldalsáv a képernyőn marad, alacsony képernyőn is elérhető az alja, mobilon nem ragad', async ({ page }) => {
  const side = page.locator('.side');
  const middle = () => page.evaluate(() => scrollTo({ top: document.querySelector('.list')!.scrollHeight / 2, behavior: 'instant' }));
  await page.setViewportSize({ width: 1280, height: 1600 });
  await page.goto('/');
  await middle();
  await expect.poll(async () => Math.round((await side.boundingBox())!.y)).toBe(24);
  await page.setViewportSize({ width: 1280, height: 700 });
  await middle();
  await expect.poll(async () => { const b = (await side.boundingBox())!; return Math.round(b.y + b.height); }).toBe(676);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(side).toHaveCSS('position', 'static');
});

test('gépen a lista alja homályba vész, a lábléc és az utolsó kártya nem, mobilon nincs homály', async ({ page, browser, baseURL }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' }); // a beúszás közben még elmozdulna a mért lista
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  const blur = () => [getComputedStyle(document.querySelector('.catalog')!, '::after').backdropFilter, getComputedStyle(document.querySelector('.catalog')!, '::after').height];
  expect(await page.evaluate(blur)).toEqual(['blur(6px)', '96px']);
  await page.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }));
  await expect(page.locator('.foot')).toBeInViewport({ ratio: 0.99 });
  // A homály a lista utáni 96 képpontot tölti ki, a lábléc az alatt kezdődik.
  const bottom = async (selector: string) => { const b = (await page.locator(selector).last().boundingBox())!; return b.y + b.height; };
  expect(await bottom('.catalog') - await bottom('.list li:visible')).toBeGreaterThan(95);
  expect((await page.locator('.foot').boundingBox())!.y).toBeGreaterThan(await bottom('.catalog') - 1);
  const phone = await browser.newContext({ baseURL, viewport: { width: 1000, height: 800 }, isMobile: true, hasTouch: true });
  const touch = await phone.newPage();
  await touch.goto('/');
  expect((await touch.evaluate(blur))[0]).toBe('none');
  await phone.close();
});

test('a keresősáv feliratai egyik szélességen sem lógnak ki és nem vágódnak le', async ({ page }) => {
  await page.goto('/');
  for (const width of [320, 360, 390, 414, 430, 600, 860, 928, 940, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    const cut = await page.evaluate(() => {
      const free = document.querySelector<HTMLElement>('.free')!;
      const select = document.querySelector<HTMLSelectElement>('.field select')!;
      const pen = document.createElement('canvas').getContext('2d')!;
      const style = getComputedStyle(select);
      pen.font = `${style.fontSize} ${style.fontFamily}`;
      const room = select.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      return { free: free.scrollWidth > free.clientWidth, select: pen.measureText('Minden téma').width > room };
    });
    expect(cut, `${width} px`).toEqual({ free: false, select: false });
  }
});
