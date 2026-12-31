// A megosztási kép (public/og.png) előállítása. Kézzel futtatandó, ha a sablon változik:
//   node scripts/brand-images.mjs
// Az eredményt commitoljuk; a build nem futtatja.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const root = fileURLToPath(new URL('..', import.meta.url));
const fontDir = `${root}node_modules/@fontsource-variable/instrument-sans/files`;
const faces = ['latin', 'latin-ext']
  .map((sub) => {
    const data = readFileSync(`${fontDir}/instrument-sans-${sub}-wght-normal.woff2`).toString('base64');
    // Tartomány nélkül a később megadott latin-ext elfedné a latin betűket.
    const range = sub === 'latin' ? 'U+0000-00FF,U+2000-206F' : 'U+0100-024F';
    return `@font-face{font-family:"Instrument Sans Variable";font-weight:400 700;unicode-range:${range};src:url(data:font/woff2;base64,${data}) format("woff2")}`;
  })
  .join('');
const tokens = readFileSync(`${root}tokens.css`, 'utf8');

const html = `<!doctype html><html lang="hu"><meta charset="utf-8"><style>${faces}${tokens}
:root{color-scheme:light}
body{margin:0;width:1200px;height:630px;box-sizing:border-box;padding:80px 96px 72px;display:flex;flex-direction:column;justify-content:space-between;background:var(--paper);color:var(--ink);font-family:var(--font);border-bottom:16px solid var(--accent)}
h1{margin:0;font-size:76px;font-weight:650;letter-spacing:-.025em;line-height:1.1;text-wrap:balance}
p{margin:32px 0 0;font-size:34px;line-height:1.35;color:var(--soft);text-wrap:balance}
.brand{font-size:44px;font-weight:700;letter-spacing:-.02em}
.brand span{color:var(--accent)}
</style>
<div><h1>Magyar szolgáltatások, amelyekkel az AI&nbsp;asszisztensed is dolgozhat</h1><p>Csak hivatalos MCP szerverek: mindegyiket maga a szolgáltató adja ki.</p></div>
<div class="brand">mcplist<span>.hu</span></div>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(html);
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: `${root}public/og.png` });
await browser.close();
