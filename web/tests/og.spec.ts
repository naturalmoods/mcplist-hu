import { test, expect } from '@playwright/test';
import { readdirSync, readFileSync } from 'node:fs';
import config from '../astro.config.mjs';

test('minden oldalnak van megosztási képe, és a kép 1200×630', () => {
  const pages = readdirSync('dist', { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.html'));
  expect(pages.length).toBeGreaterThan(0);
  const image = new URL('/og.png', config.site).href;
  for (const f of pages) {
    const html = readFileSync(`dist/${f}`, 'utf8');
    // Az átirányítás csonkja (/info) nem oldal: az előnézet a célt követi.
    if (html.includes('http-equiv="refresh"')) continue;
    for (const tag of [`property="og:image" content="${image}"`, 'property="og:image:width" content="1200"', 'property="og:image:height" content="630"', 'property="og:image:alt" content="', 'name="twitter:card" content="summary_large_image"']) {
      expect(html, f).toContain(tag);
    }
  }
  // PNG: a szélesség és a magasság az IHDR blokkban, a 16. bájttól.
  const png = readFileSync('dist/og.png');
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
});
