import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test, type Page } from '@playwright/test';

test.use({ viewport: { width: 412, height: 823 }, isMobile: true, hasTouch: true });

// Lassú hálózat: a lap a lista közepéig érkezik meg és kirajzolódik, a vége (és a szkript) csak a `finish` után.
async function halfLoaded(page: Page, baseURL: string) {
  const html = await (await fetch(`${baseURL}/`)).text();
  const cut = html.indexOf('</li>', html.length / 3) + 5;
  let finish!: () => void;
  const rest = new Promise<void>((resolve) => { finish = resolve; });
  const server = createServer(async (req, res) => {
    if (req.url === '/') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.write(html.slice(0, cut));
      await rest;
      return res.end(html.slice(cut));
    }
    const file = await fetch(baseURL + req.url);
    res.writeHead(file.status, { 'content-type': file.headers.get('content-type')! });
    res.end(Buffer.from(await file.arrayBuffer()));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`, { waitUntil: 'commit' });
  await page.waitForFunction(() => performance.getEntriesByName('first-contentful-paint').length > 0);
  return async () => {
    finish();
    await page.waitForLoadState('load');
    server.close();
  };
}

test('mobilon a lista nem mozdul el, amikor a szkript elindul', async ({ page, baseURL }) => {
  const finish = await halfLoaded(page, baseURL!);
  await finish();
  const shift = await page.evaluate(() => new Promise<number>((resolve) => {
    let sum = 0;
    new PerformanceObserver((list) => { for (const e of list.getEntries() as (PerformanceEntry & { value: number })[]) sum += e.value; }).observe({ type: 'layout-shift', buffered: true });
    requestAnimationFrame(() => setTimeout(() => resolve(sum), 100));
  }));
  expect(shift).toBeLessThan(0.02);
});

test('a szkript indulása előtt beírt keresés megmarad', async ({ page, baseURL }) => {
  const finish = await halfLoaded(page, baseURL!);
  const q = page.getByLabel('Mit bíznál rá?');
  await q.fill('nincs-ilyen-szolgaltatas');
  await finish();
  await expect(q).toHaveValue('nincs-ilyen-szolgaltatas');
  await expect(page.locator('.list li:visible')).toHaveCount(0);
});
