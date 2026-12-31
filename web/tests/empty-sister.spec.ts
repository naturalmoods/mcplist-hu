import { test, expect } from '@playwright/test';
import { listed } from '../src/lib/catalog';

const TEXT = 'Weboldalt keresel, amelyet az AI ügynök a böngésződben használ? Nézd meg a webmcp.hu-n.';
const NONE = 'asdfghjklxyz';
// Üres katalógusnál nincs űrlap és találat-próba: ezeket a tesztek kihagyják, nem törnek be betöltéskor.
const sampleHost = listed()[0]?.entry.host ?? '';
const hasCatalog = sampleHost !== '';

test('nulla találatnál a mondat a webmcp.hu-ra mutató linkkel jelenik meg', async ({ page }) => {
  test.skip(!hasCatalog, 'üres katalógus, nincs űrlap');
  await page.goto('/');
  await page.locator('input[name="q"]').fill(NONE);
  const empty = page.locator('[data-empty]');
  await expect(empty).toBeVisible();
  await expect(empty).toContainText(TEXT);
  await expect(empty.getByRole('link', { name: 'webmcp.hu', exact: true })).toHaveAttribute('href', 'https://webmcp.hu');
});

test('találat esetén a mondat nem látszik', async ({ page }) => {
  test.skip(!hasCatalog, 'üres katalógus, nincs űrlap');
  await page.goto('/');
  await page.locator('input[name="q"]').fill(sampleHost);
  await expect(page.locator('[data-empty]')).toBeHidden();
});

test('a szűrőtörlés gomb a mondat mellett is törli a keresést', async ({ page }) => {
  test.skip(!hasCatalog, 'üres katalógus, nincs űrlap');
  await page.goto('/');
  await page.locator('input[name="q"]').fill(NONE);
  await page.locator('[data-empty] button').click();
  await expect(page.locator('input[name="q"]')).toHaveValue('');
  await expect(page.locator('[data-empty]')).toBeHidden();
});
