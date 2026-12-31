import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { listed, topics } from '../src/lib/catalog';

const sections = topics(listed());
test.skip(sections.length < 3, 'legalább három téma kell');

const token = (name: string, dark: boolean) => readFileSync('tokens.css', 'utf8').match(new RegExp(`--${name}: light-dark\\((#\\w{6}), (#\\w{6})\\)`))![dark ? 2 : 1]!;
const rgb = (hex: string) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`;
const open = (page: Page, name: string) => page.locator(`select[name="${name}"]`).evaluate((el) => el.matches(':open'));

for (const scheme of ['light', 'dark'] as const) for (const name of ['tema', 'rend']) {
  test(`a lenyitott „${name}” választó az oldal színeit használja (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    await page.goto('/');
    const select = page.locator(`select[name="${name}"]`);
    await select.click();
    expect(await open(page, name)).toBe(true);
    const [first, second] = [select.locator('option').nth(0), select.locator('option').nth(1)];
    await second.hover();
    const color = (hex: string) => rgb(token(hex, scheme === 'dark'));
    await expect(second).toHaveCSS('background-color', color('tint'));
    await expect(second).toHaveCSS('color', color('ink'));
    await expect(first).toHaveCSS('color', color('accent'));
    // A kijelölt nem csak színnel tér el.
    await expect(first).toHaveCSS('font-weight', '600');
    await expect(second).toHaveCSS('font-weight', '400');
    expect(await select.evaluate((el) => getComputedStyle(el, '::picker(select)').backgroundColor)).toBe(color('raised'));
  });
}

test('billentyűzettel nyitható, léptethető, választható, az Esc változtatás nélkül zár', async ({ page }) => {
  await page.goto('/');
  const select = page.locator('select[name="tema"]');
  await select.focus();
  await page.keyboard.press('Space');
  await expect.poll(() => open(page, 'tema')).toBe(true);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Escape');
  await expect.poll(() => open(page, 'tema')).toBe(false);
  await expect(select).toHaveValue('');
  await expect(select).toBeFocused();
  await page.keyboard.press('Space');
  await expect.poll(() => open(page, 'tema')).toBe(true);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(select).toHaveValue(sections[1]!.id);
  await expect(page).toHaveURL(new RegExp(`tema=${sections[1]!.id}`));
  await expect(select).toBeFocused();
});

for (const width of [320, 390]) {
  test(`${width} px szélességen a lista nem lóg ki a képernyőről`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/');
    for (const name of ['tema', 'rend']) {
      const select = page.locator(`select[name="${name}"]`);
      await select.click();
      const boxes = await select.locator('option').evaluateAll((els) => els.map((el) => { const b = el.getBoundingClientRect(); return [b.left, b.right, b.width] as const; }));
      // A böngésző saját listájának tételei 0 szélesek: azokon a lenti mérés semmit sem bizonyítana.
      expect(Math.min(...boxes.map((b) => b[2]))).toBeGreaterThan(0);
      expect(Math.min(...boxes.map((b) => b[0]))).toBeGreaterThanOrEqual(0);
      expect(Math.max(...boxes.map((b) => b[1]))).toBeLessThanOrEqual(width);
      await page.keyboard.press('Escape');
    }
  });
}

test('alacsony képernyőn a hosszú lista a képernyőn belül görgethető', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 500 });
  await page.goto('/');
  const select = page.locator('select[name="tema"]');
  await select.click();
  await page.keyboard.press('End');
  const last = select.locator('option').last();
  await expect(last).toBeFocused();
  const box = (await last.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(500);
});

test('a zárt választó a hosszú témanevet három ponttal rövidíti, a sorrendé nem változtat szélességet', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 940, height: 800 });
  await page.goto('/');
  const tema = page.locator('select[name="tema"]');
  const height = (await tema.boundingBox())!.height;
  await tema.locator('option').nth(1).evaluate((o) => { o.textContent = 'Nagyon hosszú témanév, amely biztosan nem fér el a mezőben'; });
  await tema.selectOption(sections[0]!.id);
  expect((await tema.boundingBox())!.height).toBe(height);
  const text = tema.locator('selectedcontent');
  await expect(text).toHaveCSS('text-overflow', 'ellipsis');
  expect(await text.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
  const rend = page.locator('select[name="rend"]');
  const before = (await rend.boundingBox())!;
  await rend.selectOption('nev');
  const after = (await rend.boundingBox())!;
  expect([after.width, after.height]).toEqual([before.width, before.height]);
  expect(before.height).toBe(44);
  // Nagyított szövegnél a gomb nő, nem a feliratot vágja le.
  await rend.evaluate((el) => { el.style.fontSize = '30px'; });
  expect(await rend.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  expect((await rend.boundingBox())!.width).toBeGreaterThan(before.width);
});

test('a sorrend listája lefelé nyílik, ha ott elfér, különben felfelé', async ({ page }) => {
  const select = page.locator('select[name="rend"]');
  await page.setViewportSize({ width: 1280, height: 500 });
  await page.goto('/');
  for (const room of [200, 40]) { // ennyi hely marad a gomb alatt
    await select.evaluate((el, r) => scrollTo({ top: el.getBoundingClientRect().bottom + scrollY - innerHeight + r, behavior: 'instant' }), room);
    await select.focus();
    await page.keyboard.press('Space');
    await expect.poll(() => open(page, 'rend')).toBe(true);
    const [button, first] = [(await select.boundingBox())!, (await select.locator('option').first().boundingBox())!];
    expect(first.y > button.y, `${Math.round(500 - button.y - button.height)} px hellyel`).toBe(room > 100);
    await page.keyboard.press('Escape');
  }
});
