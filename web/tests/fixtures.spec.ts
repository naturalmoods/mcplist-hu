import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { accountNeed, levelInfo, newestHosts, problems, shownExample, topics, type Entry, type Listed, type Measured } from '../src/lib/catalog';
import { hideReason, toolChanges } from '../scripts/apply-mcp-audit.mjs';

// Teljes buildek kitalált adaton. Sorosan: ugyanazt a .astro/ munkakönyvtárat használják.
test.describe.configure({ mode: 'serial' });
test.setTimeout(120_000);

const T = '2026-01-05T10:00:00.000Z';
const entry = (host: string, extra: Partial<Entry> = {}): Entry => ({
  host, docsUrl: `https://${host}/mcp`, endpointUrl: `https://${host}/api/mcp`, entityType: 'product', sourceType: 'official',
  officialBasis: null, ownProduct: false, displayName: 'Példa', description: `Leírás: ${host}.`, category: 'Informatika',
  huRelevance: { basis: 'Magyar nyelvű oldal.', evidence: ['lang:hu', 'text:Példa'] }, state: 'published', stateNote: null, publishedAt: '2026-01-05', ...extra,
});
const measured = (host: string, extra: Partial<Measured> = {}): Measured => ({
  host, docs: { url: `https://${host}/mcp`, finalUrl: `https://${host}/mcp`, httpStatus: 200, title: 'Példa MCP szerver', description: null, lang: 'hu', mentionsMcp: true },
  endpointUrl: `https://${host}/api/mcp`, transport: 'streamable-http', auth: 'none', level: 'protocol-verified',
  serverInfo: { name: 'pelda', title: null, version: '1' }, protocolVersion: '2025-11-25', toolCount: 1,
  firstSeenAt: T, lastProbeAt: T, firstOkAt: T, lastOkAt: T, missStreak: 0, lastError: null,
  tools: [{ name: 'kereses', title: null, description: 'Leírás <img src=x onerror=alert(1)>', firstSeenAt: T, removedAt: null }], ...extra,
});

function build(entries: Entry[], servers: Measured[], webmcp?: object[]) {
  const dir = mkdtempSync(join(process.cwd(), '.tmp-build-'));
  mkdirSync(join(dir, 'snap', 'servers'), { recursive: true });
  for (const s of servers) writeFileSync(join(dir, 'snap', 'servers', `${s.host}.json`), JSON.stringify(s));
  writeFileSync(join(dir, 'catalog.json'), JSON.stringify({ version: 1, entries }));
  if (webmcp) writeFileSync(join(dir, 'webmcp.json'), JSON.stringify({ version: 1, entries: webmcp }));
  const out = join(dir, 'out');
  const env = { ...process.env, CATALOG_FILE: join(dir, 'catalog.json'), SNAPSHOT_DIR: join(dir, 'snap'), WEBMCP_CATALOG_FILE: join(dir, 'webmcp.json'), OUT_DIR: out, DIST_DIR: out };
  const cleanup = () => rmSync(dir, { recursive: true, force: true });
  try {
    execFileSync('npx', ['astro', 'build'], { env, stdio: 'pipe' });
    const verify = execFileSync('node', ['verify.mjs'], { env, encoding: 'utf8' });
    return { verify, cleanup, exists: (p: string) => existsSync(join(out, p)), read: (p: string) => readFileSync(join(out, p), 'utf8') };
  } catch (err) { cleanup(); throw err; }
}

test('üres katalógus: értelmes kezdőlap, hiányzó testvérkatalógussal is', () => {
  const b = build([], []);
  try {
    expect(b.verify).toContain('BUILD-KAPU: PASS');
    expect(b.read('index.html')).toContain('A katalógus még üres');
    expect(b.read('index.html')).toContain('<section class="sister">');
  } finally { b.cleanup(); }
});

test('szintek, átjáró, saját termék, eltűnt eszköz, review és kereszthivatkozás', () => {
  const b = build(
    [
      entry('szabad.example', { example: { question: 'Mit keressek?', tool: 'kereses' } }),
      entry('belepos.example', { ownProduct: true, example: { question: 'Ez már nem látszik?', tool: 'regi' } }),
      entry('leirt.example', { entityType: 'gateway', endpointUrl: null, example: { question: 'Hiányzó eszköz?', tool: 'nincs' } }),
      entry('var.example', { state: 'review', stateNote: 'Új jelölt.', displayName: null }),
      // Nincs a publikált tételek között: a főoldali beszélgetés nem jelenik meg, a build megy.
      entry('kzf.hu', { state: 'review', stateNote: 'Új jelölt.', displayName: null }),
    ],
    [
      measured('szabad.example', { tools: [...measured('x').tools, { name: 'regi', title: null, description: null, firstSeenAt: T, removedAt: T }] }),
      measured('belepos.example', { level: 'auth-verified', auth: 'oauth', tools: [{ name: 'regi', title: null, description: null, firstSeenAt: T, removedAt: T }], toolCount: 0 }),
      measured('leirt.example', { level: 'documented', endpointUrl: null, transport: null, auth: 'unknown', serverInfo: null, protocolVersion: null, tools: [], toolCount: 0 }),
    ],
    [{ host: 'www.szabad.example', aliases: ['szabad.example'], state: 'published' }, { host: 'belepos.example', state: 'review' }],
  );
  try {
    expect(b.verify).toContain('3 publikált, 2 review');
    const free = b.read('info/szabad.example/index.html');
    expect(free).toContain('Szabadon elérhető');
    expect(free).toContain('Megszűnt eszközök');
    expect(free).toContain('https://webmcp.hu/info/www.szabad.example/');
    expect(free).toContain('&lt;img src=x');
    expect(free).not.toContain('<img src=x');
    const own = b.read('info/belepos.example/index.html');
    expect(own).toContain('Belépéssel használható');
    expect(own).toContain('saját terméke');
    expect(own).not.toContain('data-cross');
    const gateway = b.read('info/leirt.example/index.html');
    expect(gateway).toContain('Leírás alapján');
    expect(gateway).toContain('Ez egy átjáró');
    expect(b.exists('info/var.example/index.html')).toBe(false);
    // Eltűnt vagy hiányzó eszköznél a kérdés nem látszik, a tétel a listában marad.
    const home = b.read('index.html');
    expect(home).toContain('Kérdezd meg: „Mit keressek?”');
    expect(home).not.toContain('Ez már nem látszik?');
    expect(home).not.toContain('Hiányzó eszköz?');
    expect(home.split('Kérdezd meg:').length - 1).toBe(1);
    expect(home).toContain('href="/info/belepos.example/"');
    expect(home).toContain('href="/info/leirt.example/"');
    expect(home).not.toContain('class="talk"');
    // Beszélgetés nélkül is a fejrészben áll a beküldés.
    expect(home.indexOf('class="add"')).toBeGreaterThan(0);
    expect(home.indexOf('class="add"')).toBeLessThan(home.indexOf('class="columns"'));
    expect(b.read('meres/index.html')).not.toContain('asszisztensen át kértük le');
    expect(b.exists('info/belepos.example/index.html')).toBe(true);
    expect(b.exists('info/leirt.example/index.html')).toBe(true);
  } finally { b.cleanup(); }
});

test('a főoldalon csak a publikált tétel beszélgetése jelenik meg', () => {
  const b = build([entry('promnet.hu'), entry('kzf.hu', { state: 'review', stateNote: 'Új jelölt.', displayName: null })], [measured('promnet.hu')]);
  try {
    const home = b.read('index.html');
    expect(home.split('class="you"').length - 1).toBe(1);
    expect(home).toContain('bruttó 600 ezer');
    expect(home).not.toContain('Magyar Közlöny');
    expect(b.read('meres/index.html')).toContain('látható beszélgetést kézzel');
  } finally { b.cleanup(); }
});

test('„Próbáld ki most” csak mért szintnél, fiók nélkül, szervercímmel és élő példakérdéssel', () => {
  const example = { question: 'Mit keressek?', tool: 'kereses' };
  const b = build(
    [
      entry('jo.example', { example }),
      entry('belepos.example', { example }),
      entry('fiokos.example', { example, account: 'required' }),
      entry('cimtelen.example', { endpointUrl: null, example }),
      entry('nema.example'),
    ],
    [measured('jo.example'), measured('belepos.example', { level: 'auth-verified', auth: 'oauth' }), measured('fiokos.example'), measured('cimtelen.example', { endpointUrl: null }), measured('nema.example')],
  );
  try {
    const shown = (host: string) => b.read(`info/${host}.example/index.html`).includes('Próbáld ki most');
    expect(['jo', 'belepos', 'fiokos', 'cimtelen', 'nema'].filter(shown)).toEqual(['jo']);
    const level = (host: string) => /class="level"[^>]*>([^<]*)</.exec(b.read(`info/${host}.example/index.html`))?.[1];
    expect(['jo', 'fiokos'].map(level)).toEqual(['Szabadon elérhető', 'Belépéssel használható']);
  } finally { b.cleanup(); }
});

test('hibás publikált bejegyzésnél a build megáll', () => {
  expect(() => build([entry('szabad.example', { sourceType: 'community' })], [measured('szabad.example')])).toThrow();
});

test('publikálási nap nélkül vagy jövőbeli nappal a build megáll', () => {
  for (const publishedAt of [undefined, '2999-01-01']) {
    expect(() => build([entry('a.example', { publishedAt })], [measured('a.example')])).toThrow(/publishedAt/);
  }
});

test('csak a legutóbbi publikálási nap tételei újak, a review nem számít', () => {
  const day = (host: string, publishedAt: string, extra: Partial<Entry> = {}) => entry(host, { publishedAt, ...extra });
  const list = [day('a.example', '2026-01-05'), day('b.example', '2026-01-07'), day('c.example', '2026-01-07'),
    day('d.example', '2026-01-09', { state: 'review', stateNote: 'Vár.' })];
  expect([...newestHosts(list)]).toEqual(['b.example', 'c.example']);
  expect([...newestHosts([...list, day('e.example', '2026-01-08')])]).toEqual(['e.example']);
  expect([...newestHosts([])]).toEqual([]);

  const b = build(list, ['a', 'b', 'c'].map((h) => measured(`${h}.example`)));
  try {
    const marked = b.read('index.html').split('<li data-category').slice(1).filter((li) => li.includes('data-new="2026-01-07"'));
    expect(marked.map((li) => li.match(/href="\/info\/([^/]+)\//)![1])).toEqual(['b.example', 'c.example']);
  } finally { b.cleanup(); }
});

test('hibás account értéknél a build megáll', () => {
  expect(() => build([entry('a.example', { account: 'talan' as Entry['account'] })], [measured('a.example')])).toThrow(/account/);
});

test('validáció', () => {
  const m = measured('a.example');
  const check = (e: Partial<Entry>, mm: Measured | null = m, w: Parameters<typeof problems>[2] = []) => problems(entry('a.example', e), mm, w).join();
  expect(check({})).toBe('');
  expect(check({ sourceType: 'community' })).toContain('hivatalos');
  expect(check({ displayName: 'Kitalált' })).toContain('kitalalt');
  expect(check({ huRelevance: { basis: 'x', evidence: ['text:nincs ilyen'] } })).toContain('nem igazolja');
  expect(check({ huRelevance: null })).toContain('huRelevance');
  expect(check({ category: 'Egyéb' })).toContain('kategória');
  expect(check({ docsUrl: 'http://a.example' })).toContain('https');
  expect(check({ endpointUrl: 'https://mas.example/mcp' })).toContain('mérd újra');
  expect(check({}, null)).toContain('nincs mérése');
  expect(check({}, measured('a.example', { level: null }))).toContain('szint');
  const foreign = measured('a.example', { docs: { ...m.docs, finalUrl: 'https://nema.example/mcp' } });
  expect(check({}, foreign)).toContain('officialBasis');
  expect(check({ officialBasis: 'Azonos cég.' }, foreign)).toBe('');
  expect(check({}, m, [{ host: 'a.example', description: 'Leírás: a.example.' }])).toContain('egyezik');
  expect(check({ state: 'review', stateNote: null })).toContain('stateNote');
  expect(check({ keywords: ['patika'] })).toBe('');
  expect(check({ keywords: ['patika', ' '] })).toContain('keywords');
  expect(check({ keywords: 'patika' as unknown as string[] })).toContain('keywords');
  expect(check({ keywords: [1] as unknown as string[] })).toContain('keywords');
  for (const publishedAt of [undefined, '', '2026-1-5', '2026-02-30', '2999-01-01']) expect(check({ publishedAt })).toContain('publishedAt');
  expect(check({ publishedAt: undefined, state: 'review', stateNote: 'Vár.' })).toBe('');
  expect(check({ account: 'required' })).toBe('');
  expect(check({ account: 'talan' as Entry['account'] })).toContain('account');
  expect(check({ example: { question: 'Mi?', tool: 'kereses' } })).toBe('');
  expect(check({ example: { question: 'Mi?', tool: 'nincs' } })).toBe('');
  expect(check({ example: { question: ' ', tool: 'kereses' } })).toContain('example');
  expect(check({ example: { question: 'Mi?' } as unknown as Entry['example'] })).toContain('example');
  expect(check({ example: 'Mi?' as unknown as Entry['example'] })).toContain('example');
  expect(check({ example: null as unknown as Entry['example'] })).toContain('example');
});

test('fiókigény: a nyilvános eszközlista mellett is lehet kötelező a fiók, a mért belépést a kurált mező nem írja felül', () => {
  const need = (level: Listed['level'], account?: Entry['account']) => accountNeed({ level, entry: entry('a.example', { account }) as Listed['entry'] });
  expect(need('protocol-verified')).toBe('none');
  expect(need('protocol-verified', 'required')).toBe('required');
  const label = (account?: Entry['account']) => levelInfo({ level: 'protocol-verified', entry: entry('a.example', { account }) as Listed['entry'] }).label;
  expect(label()).toBe('Szabadon elérhető');
  expect(label('required')).toBe('Belépéssel használható');
  expect(need('auth-verified', 'none')).toBe('required');
  expect(need('documented', 'none')).toBe('none');
  expect(need('documented')).toBeNull();
});

test('témák: az egytételes kategória az Egyéb alá kerül, a legtöbb fiók nélküli tétel elöl', () => {
  const item = (host: string, category: string, level: Listed['level']) => ({ entry: entry(host, { category }), measured: measured(host), level, webmcpUrl: null }) as Listed;
  const list = [
    item('a.example', 'Marketing', 'auth-verified'), item('b.example', 'Marketing', 'auth-verified'), item('c.example', 'Marketing', 'auth-verified'),
    item('d.example', 'Oktatás', 'protocol-verified'), item('e.example', 'Oktatás', 'auth-verified'),
    item('f.example', 'Közlekedés', 'protocol-verified'), item('g.example', 'Informatika', 'documented'),
  ];
  expect(topics(list).map((t) => [t.name, t.id, t.items.length])).toEqual([['Oktatás', 'oktatas', 2], ['Marketing', 'marketing', 3], ['Egyéb', 'egyeb', 2]]);
  expect(topics([])).toEqual([]);
});

test('példakérdés csak élő eszköznél látszik', () => {
  const m = measured('a.example', { tools: [{ name: 'kereses', title: null, description: null, firstSeenAt: T, removedAt: null }, { name: 'regi', title: null, description: null, firstSeenAt: T, removedAt: T }] });
  const ex = { question: 'Mi?', tool: 'kereses' };
  expect(shownExample(entry('a.example', { example: ex }), m)).toEqual(ex);
  expect(shownExample(entry('a.example', { example: { question: 'Mi?', tool: 'regi' } }), m)).toBeNull();
  expect(shownExample(entry('a.example', { example: { question: 'Mi?', tool: 'nincs' } }), m)).toBeNull();
  expect(shownExample(entry('a.example'), m)).toBeNull();
});

test('levétel és eszközváltozás', () => {
  const now = Date.parse(T);
  const day = (n: number) => new Date(now - n * 864e5).toISOString();
  expect(hideReason(measured('a.example'), now)).toBeNull();
  expect(hideReason(measured('a.example', { missStreak: 1, lastOkAt: day(7) }), now)).toBeNull();
  expect(hideReason(measured('a.example', { missStreak: 2, lastOkAt: day(14) }), now)).toContain('két egymás utáni');
  expect(hideReason(measured('a.example', { lastOkAt: day(22) }), now)).toContain('21 napnál');
  const tool = (name: string, description: string) => ({ name, title: null, description, firstSeenAt: T, removedAt: null });
  expect(toolChanges(measured('a', { tools: [tool('a', '1'), tool('b', '1')] }), measured('a', { tools: [tool('b', '2'), tool('c', '1')] })))
    .toEqual({ added: ['c'], removed: ['a'], changed: ['b'] });
});

test('a hosztilis megjelenített név nem zárja le a JSON-LD script elemet', () => {
  const name = 'Példa </script><script>alert(1)</script>';
  // A név szavainak a mért oldalon is szerepelniük kell, különben a validáció elutasítja.
  const m = measured('gonosz.example');
  const b = build([entry('gonosz.example', { displayName: name })], [{ ...m, docs: { ...m.docs, title: name } }]);
  try {
    const json = b.read('info/gonosz.example/index.html').match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)![1]!;
    expect(JSON.parse(json).itemListElement[1].name).toBe(name);
  } finally { b.cleanup(); }
});
