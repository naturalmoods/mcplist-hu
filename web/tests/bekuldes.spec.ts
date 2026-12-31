import { test, expect } from '@playwright/test';
import { docsAddress, onRequestPost } from '../functions/bekuldes';

const post = (oldal: string) => {
  const body = new URLSearchParams({ oldal }).toString();
  return onRequestPost({ env: { GITHUB_TOKEN: 't' }, request: new Request('https://mcplist.hu/bekuldes', { method: 'POST', body, headers: {
    'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': String(body.length) } }) });
};
const hash = (res: Response) => new URL(res.headers.get('Location')!).hash;

test('beküldés: a leírás címe útvonallal, lekérdezés és horgony nélkül', () => {
  expect(docsAddress(' https://Pelda.hu/sugo/mcp/?token=titok#x ')).toBe('pelda.hu/sugo/mcp');
  expect(docsAddress('pelda.hu')).toBe('pelda.hu');
  for (const bad of ['', 'nem cím', 'http://127.0.0.1/mcp', 'javascript:alert(1)', `pelda.hu/${'a'.repeat(250)}`]) expect(docsAddress(bad), bad).toBeNull();
});

test('beküldés: saját címkés issue, ismétlés nélkül, felső korláttal', async () => {
  const realFetch = globalThis.fetch;
  const opened: unknown[] = [];
  let queued: { title: string }[] = [{ title: 'pelda.hu/mcp' }];
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    if (init.method === 'POST') { opened.push(JSON.parse(String(init.body))); return new Response('{}', { status: 201 }); }
    expect(url).toContain('labels=bekuldes-mcp&state=open');
    return Response.json(queued);
  }) as typeof fetch;
  try {
    expect(hash(await post('pelda.hu/mcp/'))).toBe('#koszonjuk');
    expect(opened).toEqual([]);
    expect(hash(await post('https://pelda.hu/sugo'))).toBe('#koszonjuk');
    expect(opened).toEqual([expect.objectContaining({ title: 'pelda.hu/sugo', labels: ['bekuldes-mcp'] })]);
    queued = Array.from({ length: 100 }, (_, i) => ({ title: `x${i}.hu` }));
    expect(hash(await post('uj.hu/mcp'))).toBe('#hiba');
    expect(opened).toHaveLength(1);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('beküldés oldal: a menüből elérhető, csak a kapott visszajelzés látszik, hiba után megmarad a cím', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('navigation', { name: 'Fő navigáció' }).getByRole('link', { name: 'Beküldés' }).click();
  await expect(page.locator('.result:visible')).toHaveCount(0);
  await page.evaluate(() => sessionStorage.setItem('mcplist-bekuldes', 'rossz cím'));
  await page.goto('/bekuldes/?x#hibas-cim');
  await expect(page.locator('#hibas-cim')).toBeFocused();
  await expect(page.locator('.result:visible')).toHaveCount(1);
  await expect(page.getByLabel('Az MCP leírás címe')).toHaveValue('rossz cím');
});
