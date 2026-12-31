import { test, expect } from '@playwright/test';

const TEXT = 'Olyan weboldalt keresel, amelyet az AI ügynök a böngésződben használ? Azt a webmcp.hu-n találod.';

test('a mondat a katalógus után áll, a webmcp.hu link a saját címére mutat', async ({ page }) => {
  await page.goto('/');
  const sentence = page.locator('.sister p', { hasText: 'Azt a webmcp.hu-n találod' });
  await expect(sentence).toHaveCount(1);
  await expect(sentence).toHaveText(TEXT);
  await expect(sentence.getByRole('link', { name: 'webmcp.hu', exact: true })).toHaveAttribute('href', 'https://webmcp.hu');
  const after = await page.evaluate(() => {
    const p = document.querySelector('.sister p')!;
    return !!(p.compareDocumentPosition(document.querySelector('.list, .empty')!) & Node.DOCUMENT_POSITION_PRECEDING);
  });
  expect(after).toBe(true);
});

test('a szakasz linkje az összehasonlító táblázathoz visz a webmcp.hu #mcp szakaszán', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.sister').getByRole('link', { name: 'Mi a különbség az MCP és a WebMCP között?', exact: true }))
    .toHaveAttribute('href', 'https://webmcp.hu/mi-az-a-webmcp/#mcp');
});

test('390 pxen nincs vízszintes görgetés a főoldalon', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  // A rag nem szakadhat el a névtől a sor végén.
  expect(await page.locator('.sister p a').first().evaluate((a) => {
    const suffix = document.createRange();
    suffix.selectNodeContents(a.nextSibling!);
    suffix.setEnd(a.nextSibling!, 2);
    const tops = [a, suffix].flatMap((n) => [...n.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top)));
    return Math.max(...tops) - Math.min(...tops);
  })).toBeLessThan(10);
  const widths = await page.evaluate(() => ({ page: document.documentElement.scrollWidth, window: window.innerWidth }));
  expect(widths.page).toBeLessThanOrEqual(widths.window);
});
