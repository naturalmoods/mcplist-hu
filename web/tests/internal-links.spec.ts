import { test, expect } from '@playwright/test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import config from '../astro.config.mjs';

const OWN = ['https://webmcp.hu', config.site!].map((u) => new URL(u).host);

test('a buildben nincs záró perjel nélküli belső oldallink', () => {
  const bad: string[] = [];
  let checked = 0;
  for (const file of readdirSync('dist', { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.html'))) {
    const html = readFileSync(join('dist', file), 'utf8');
    // Az Astro átirányító lapjai az astro.config `redirects` célját viszik; azok nem oldallinkek.
    if (html.includes('http-equiv="refresh"') && html.includes('Redirecting from')) continue;
    for (const [, href] of html.matchAll(/<a\s[^>]*?(?<![-\w])href="([^"]*)"/g)) {
      const url = new URL(href!, config.site);
      if (!OWN.includes(url.host) || href!.startsWith('#')) continue;
      checked++;
      // A kiterjesztéseket fel kell sorolni: a hostnevekben is van pont (/info/pelda.hu).
      if (!url.pathname.endsWith('/') && !/\.(png|svg|ico|json|txt|xml)$|^\/mcp$/.test(url.pathname)) bad.push(`${file}: ${href}`);
    }
  }
  expect(checked).toBeGreaterThan(0);
  expect(bad).toEqual([]);
});

test('az aktív menüpont a perjeles linkekkel is jelölve van', async ({ page }) => {
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: 'Fő navigáció' });
  for (const path of ['/meres/', '/bekuldes/']) {
    await nav.locator(`a[href="${path}"]`).click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(nav.locator('a[aria-current="page"]')).toHaveAttribute('href', path);
  }
});
