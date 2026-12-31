// Build-kapu: a publikált katalógus tényleg átment-e a buildbe, és más nem került ki.
// A katalógus tartalmi hibáinál már maga a build megáll (src/lib/catalog.ts).
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { listed, readCatalog } from './src/lib/catalog.ts';
import { CONVERSATIONS } from './src/data/conversations.ts';

const DIST = process.env.DIST_DIR ?? process.env.OUT_DIR ?? 'dist';
const fail = [];
const ok = (cond, msg) => { if (!cond) fail.push(msg); };
const read = (p) => readFileSync(join(DIST, p), 'utf8');
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#38': '&', '#60': '<', '#62': '>', '#34': '"', '#39': "'" };
const plain = (html) => html.replace(/<(script|style)[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]*>/g, '').replace(/&(#?\w+);/g, (m, k) => ENT[k] ?? m);

const items = listed();
const index = read('index.html');
const home = plain(index);
for (const { entry, measured, level } of items) {
  const file = join('info', entry.host, 'index.html');
  if (!existsSync(join(DIST, file))) { fail.push(`${entry.host}: nincs adatlapja`); continue; }
  const page = plain(read(file));
  for (const text of [entry.displayName, entry.description]) {
    ok(home.includes(text), `${entry.host}: nincs a kezdőlapon: ${text}`);
    ok(page.includes(text), `${entry.host}: nincs az adatlapon: ${text}`);
  }
  ok(read(file).includes(`data-level="${level}"`), `${entry.host}: hiányzó ellenőrzési szint`);
  ok(page.includes('A mérés az eszközöket csak észlelte, egyiket sem hívta meg.'), `${entry.host}: hiányzik, hogy nem hívtunk eszközt`);
  for (const t of measured.tools) ok(page.includes(t.name), `${entry.host}: hiányzó eszköz: ${t.name}`);
}
const info = join(DIST, 'info');
const pages = existsSync(info) ? readdirSync(info, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name) : [];
const published = new Set(items.map((i) => i.entry.host));
for (const p of pages) ok(published.has(p), `nem publikált host oldala került ki: ${p}`);
ok((index.match(/<li data-category/g) ?? []).length === items.length, 'a kezdőlap tételszáma eltér');
for (const p of ['404.html', 'meres/index.html', 'bekuldes/index.html', 'katalogus.json', 'robots.txt', 'sitemap-index.xml']) ok(existsSync(join(DIST, p)), `hiányzik: ${p}`);
ok(!/undefined|NaN|\[object Object\]/.test(home), 'kitöltetlen érték a kezdőlapon');
// A mérésről tett ígéret két mondata cserélődött: a régi szöveg a buildben sehol nem maradhat.
const RETIRED = ['Nem hívunk meg egyetlen eszközt sem.', 'Az eszközöket csak észleltük, egyiket sem hívtuk meg.'];
for (const f of readdirSync(DIST, { recursive: true }).filter((f) => f.endsWith('.html'))) {
  for (const old of RETIRED) ok(!plain(read(f)).includes(old), `régi mondat maradt: ${f}`);
}
const promise = plain(read('meres/index.html'));
ok(promise.includes('A mérés során nem hívunk meg egyetlen eszközt sem.'), 'hiányzik a mérés pontosított ígérete');
// Csak publikált tétel beszélgetése kerülhet ki, és a magyarázat csak vele együtt.
const talks = CONVERSATIONS.filter((c) => published.has(c.host));
ok(index.includes('class="talk"') === talks.length > 0, 'a főoldali kártya nem a publikált tételeket követi');
for (const c of CONVERSATIONS) ok(index.includes(`</span>${c.question}</p>`) === published.has(c.host), `a beszélgetés nem a ${c.host} állapotát követi`);
ok(promise.includes('A főoldalon látható beszélget') === talks.length > 0, 'a beszélgetés magyarázata nem a kártyát követi');

console.log(`${items.length} publikált, ${readCatalog().length - items.length} review`);
if (fail.length) { console.error(`❌ BUILD-KAPU: FAIL\n- ${fail.join('\n- ')}`); process.exit(1); }
console.log('BUILD-KAPU: PASS');
