import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { listed } from '../src/lib/catalog';

const read = (path: string) => readFileSync(`${process.env.DIST_DIR ?? 'dist'}/${path}index.html`, 'utf8');
const blocks = (html: string) =>
  [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]!));
const canonical = (html: string) => html.match(/<link rel="canonical" href="([^"]+)"/)![1]!;

test('a főoldalon pontosan egy WebSite van, a canonical címmel', () => {
  const html = read('');
  expect(blocks(html)).toEqual([{ '@context': 'https://schema.org', '@type': 'WebSite', name: 'mcplist.hu', url: canonical(html) }]);
});

test('minden adatlapon egy BreadcrumbList', () => {
  const home = canonical(read(''));
  for (const { entry } of listed()) {
    const html = read(`info/${entry.host}/`);
    expect(blocks(html), entry.host).toEqual([{
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Katalógus', item: home },
        { '@type': 'ListItem', position: 2, name: entry.displayName, item: canonical(html) },
      ],
    }]);
  }
});
