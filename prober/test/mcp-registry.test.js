'use strict';

const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { candidates, code, report } = require('../src/mcp/registry');

// A mentett jegyzékválasz két lapja. A tesztek csak a helyi álszervert hívják.
const PAGES = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'mcp-registry.json'), 'utf8'));
const CATALOG = { version: 1, entries: [{
  host: 'ismert.hu', docsUrl: 'https://www.ismert.hu/mcp', endpointUrl: 'https://api.ismert.example/mcp', entityType: 'product', sourceType: 'official',
  officialBasis: null, ownProduct: false, displayName: null, description: null, category: null, huRelevance: null, state: 'review', stateNote: 'Teszt.',
}] };
const SINCE = '2026-12-24T00:00:00.000Z';

let server, api, reply, seen, dir;
before(async () => {
  server = http.createServer((req, res) => {
    const q = new URL(req.url, 'http://x').searchParams;
    seen.push(Object.fromEntries(q));
    const [status, body] = reply(q);
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(typeof body === 'string' ? body : JSON.stringify(body));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  api = `http://127.0.0.1:${server.address().port}/v0/servers`;
});
after(() => server.close());
beforeEach(() => {
  seen = [];
  reply = (q) => [200, PAGES[q.has('cursor') ? 1 : 0]];
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-registry-'));
  fs.writeFileSync(path.join(dir, 'catalog.json'), JSON.stringify(CATALOG));
  fs.writeFileSync(path.join(dir, 'registry.json'), JSON.stringify({ updatedSince: SINCE }));
});

const run = (url = api) => new Promise((resolve) => execFile(process.execPath, [path.join(__dirname, '..', 'bin', 'mcp-registry.js')],
  { env: { ...process.env, REGISTRY_API: url, CATALOG_FILE: path.join(dir, 'catalog.json'), REGISTRY_STATE: path.join(dir, 'registry.json') } },
  (err, stdout, stderr) => resolve({ exit: err ? err.code : 0, stdout, stderr })));
const entries = () => JSON.parse(fs.readFileSync(path.join(dir, 'catalog.json'), 'utf8')).entries;
const since = () => JSON.parse(fs.readFileSync(path.join(dir, 'registry.json'), 'utf8')).updatedSince;

test('mindkét lapról a magyar tétel kerül be, review állapotban; a nem magyar és az ismert host kimarad', async () => {
  const start = new Date().toISOString();
  const r = await run();
  assert.equal(r.exit, 0, r.stderr);
  assert.deepEqual(entries().map((e) => e.host), ['ismert.hu', 'leirasa-magyar.example', 'uj.hu']);
  assert.ok(entries().every((e) => e.state === 'review' && e.stateNote));
  assert.equal(entries()[2].endpointUrl, 'https://uj.hu/api/mcp');
  assert.deepEqual(seen.map((q) => [q.updated_since, q.version, q.cursor]), [[SINCE, 'latest', undefined], [SINCE, 'latest', 'lap2']]);
  assert.ok(since() >= start && since() <= new Date().toISOString());
  assert.doesNotMatch(r.stdout, /compare\.ac|ismert\.hu/);
  // Webhely vagy érvényes végpont nélkül csak a listára kerül, a teljes adatával.
  assert.match(r.stdout, /`TACITo` \(csak a listán\)\n {2}- név: `io\.github\.gad45\/tacito-mcp`\n {2}- leírás: `Hungarian invoicing.*`\n {2}- webhely: `https:\/\/tacito\.hu\/mcp-szerver`\n {2}- végpont: nincs/);
  for (const name of ['hu.titkositatlan/mcp', 'hu.hibas/mcp', 'hu.kodtar/mcp']) assert.match(r.stdout, new RegExp(`csak a listán\\)\\n {2}- név: \`${name}\``));
});

test('a második futás ugyanazt a szolgáltatót nem veszi fel újra', async () => {
  await run();
  const first = entries();
  const r = await run();
  assert.equal(r.exit, 0, r.stderr);
  assert.deepEqual(entries(), first);
  assert.doesNotMatch(r.stdout, /felvéve/);
});

for (const [name, answer] of [
  ['HTTP 500', () => [500, {}]],
  ['nem JSON', () => [200, '<html>']],
  ['servers nélküli válasz', () => [200, { hiba: true }]],
  ['hibás második lap', (q) => (q.has('cursor') ? [502, ''] : [200, PAGES[0]])],
  ['körbe járó lapozás', () => [200, PAGES[0]]],
]) {
  test(`sikertelen lekérés (${name}): semmi nem íródik, a következő futás ugyanonnan indul`, async () => {
    reply = answer;
    const r = await run();
    assert.equal(r.exit, 1);
    assert.equal(r.stdout, '');
    assert.equal(since(), SINCE);
    assert.deepEqual(entries(), CATALOG.entries);
    reply = (q) => [200, PAGES[q.has('cursor') ? 1 : 0]];
    seen = [];
    assert.equal((await run()).exit, 0);
    assert.equal(seen[0].updated_since, SINCE);
  });
}

test('nem elérhető jegyzéknél hibával lép ki', async () => {
  const r = await run('http://127.0.0.1:1/v0/servers');
  assert.equal(r.exit, 1);
  assert.equal(since(), SINCE);
});

const item = (server) => ({ server: { name: 'hu.teszt/mcp', ...server } });

test('hibás alakú tétel nem állítja meg a feldolgozást', () => {
  const junk = [null, 5, {}, { server: null }, { server: { name: 5 } }, item({ remotes: 'x', websiteUrl: {}, description: [] }), item({ remotes: [null, { url: 5 }] })];
  assert.equal(candidates(junk, []).length, 2);
  assert.ok(candidates(junk, []).every((c) => c.host === null));
});

test('közös tárhelyen futó két külön szolgáltató is megmarad, ugyanaz a webhely egyszer szerepel', () => {
  const at = (site, p) => item({ websiteUrl: `https://${site}/`, remotes: [{ url: `https://kozos.example/${p}` }] });
  assert.deepEqual(candidates([at('a.hu', 'a'), at('b.hu', 'b'), at('www.a.hu', 'c')], []).map((c) => c.host), ['a.hu', 'b.hu']);
});

test('a lista a katalógusba kerülő végpontot mutatja, a sikertelen felvételt külön jelzi', () => {
  const [c] = candidates([item({ websiteUrl: 'https://x.hu/', remotes: [{ url: 'http://rossz.example/mcp' }, { url: 'https://jo.example/mcp' }] })], []);
  assert.match(report([c]), /nem sikerült felvenni[^]*végpont: `https:\/\/jo\.example\/mcp`/);
  assert.match(report([{ ...c, added: true }]), /felvéve, review/);
});

test('a jegyzék szövege nem tud kitörni a kódrészletből', () => {
  const evil = '`` @valaki\n# cím <img src=x onerror=1> [link](https://rossz.example) #1\u2028\u0000`';
  assert.equal(code(evil), '`@valaki # cím <img src=x onerror=1> [link](https://rossz.example) #1`');
  assert.equal(code('` \n'), 'nincs');
  assert.equal(code(undefined), 'nincs');
  const out = report(candidates([item({ title: evil, description: evil, websiteUrl: `https://x.hu/${evil}`, remotes: [{ url: evil }] })], []));
  // A mi címkéinken kívül minden kódrészletben áll.
  for (const line of out.split('\n')) assert.match(line, /^(- `[^`]+` \(csak a listán\)| {2}- (név|leírás|webhely|végpont): `[^`]+`)$/);
});

test('sok jelöltnél a lista a GitHub korlátja alatt marad', () => {
  const many = Array.from({ length: 500 }, (_, i) => item({ description: 'x'.repeat(5000), websiteUrl: `https://a${i}.hu/` }));
  const out = report(candidates(many, []));
  assert.ok(out.length < 60000 && out.endsWith('és még 440 jelölt'));
});
