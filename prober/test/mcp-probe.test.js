'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');
const os = require('node:os');
const path = require('node:path');
const { VERSIONS, MODERN, pickMessage } = require('../src/mcp/client');
const { probeServer, readDocs } = require('../src/mcp/probe');
const { McpStore, nextRow } = require('../src/mcp/store');
const { SqliteSink } = require('../src/sinks/sqlite');
const { validateTools } = require('../src/tools');

const TOOL = { name: 'kereses', description: 'Keresés <b>itt</b>', inputSchema: { type: 'object' } };
const DOCS = '<html lang="hu"><title>Példa &amp; Társa</title><meta name="description" content="Leírás"><body>MCP szerver</body></html>';
const cfg = { userAgent: 'MCPListHU-Bot/0.1 (+https://mcplist.hu/meres)', respectRobots: true, robotsTokens: ['mcplisthu-bot'], robotsTimeoutMs: 2000, prefilterTimeoutMs: 2000, mcpTimeoutMs: 1000 };

// Helyi álszerver: az első hostcímke választja ki a viselkedést. Külső hálózat nincs.
let server;
const seen = [];
const realRequest = http.request;
before(async () => {
  server = http.createServer(async (req, res) => {
    let body = '';
    for await (const c of req) body += c;
    const mode = req.headers.host.split('.')[0];
    const msg = body ? JSON.parse(body) : null;
    seen.push({ mode, http: req.method, url: req.url, method: msg?.method, headers: req.headers });
    const send = (status, data, headers = {}) => { res.writeHead(status, { 'content-type': 'application/json', ...headers }); res.end(typeof data === 'string' ? data : JSON.stringify(data)); };
    const reply = (result) => ({ jsonrpc: '2.0', id: msg.id, result });
    if (req.url === '/robots.txt') return mode === 'tiltott' ? send(200, 'User-agent: MCPListHU-Bot\nDisallow: /') : send(404, '');
    if (req.url === '/docs') return send(200, DOCS, { 'content-type': 'text/html' });
    if (req.url.startsWith('/.well-known/')) {
      return mode === 'oauth' && req.url === '/.well-known/oauth-protected-resource/mcp'
        ? send(200, { resource: 'https://oauth.example/mcp', authorization_servers: ['https://oauth.example'] }) : send(404, '');
    }
    if (mode === 'oauth' || mode === 'kulcs') return send(401, { error: 'x' }, { 'www-authenticate': 'Bearer' });
    if (mode === 'hibas') return send(200, '{nem json');
    if (mode === 'nema') return undefined;
    if (mode === 'modern') {
      if (msg.method !== 'tools/list') return send(400, { jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: 'x' } });
      return send(200, reply({ tools: [TOOL], _meta: { 'io.modelcontextprotocol/serverInfo': { name: 'uj' } } }));
    }
    if (msg?.method === 'initialize') {
      return send(200, reply({ protocolVersion: '2025-06-18', capabilities: {}, serverInfo: { name: 'pelda', version: '1' } }), { 'mcp-session-id': 's1' });
    }
    if (msg?.method === 'notifications/initialized') return send(202, '');
    if (req.method === 'DELETE') return send(200, '');
    if (mode === 'nagy') return send(200, reply({ tools: [{ name: 'x', description: 'a'.repeat(3 * 1024 * 1024) }] }));
    if (mode === 'sok') return send(200, reply({ tools: Array.from({ length: 513 }, (_, i) => ({ name: `t${i}` })) }));
    if (mode === 'sse') {
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.write('id: 1\ndata:\n\ndata: {"jsonrpc":"2.0","method":"notifications/message"}\n\n');
      return setTimeout(() => res.write(`event: message\ndata: ${JSON.stringify(reply({ tools: [TOOL] }))}\n\n`), 20); // nyitva marad
    }
    if (mode === 'lapoz' && !msg.params?.cursor) return send(200, reply({ tools: [TOOL], nextCursor: 'k2' }));
    return send(200, reply({ tools: [{ ...TOOL, name: mode === 'lapoz' ? 'masodik' : 'kereses' }] }));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
});
after(() => { server.closeAllConnections(); server.close(); });

function probe(t, mode, extra = {}) {
  t.mock.method(https, 'request', (o) => realRequest({
    host: '127.0.0.1', port: server.address().port, path: o.path, method: o.method, headers: { ...o.headers, host: o.hostname },
  }));
  return probeServer({ host: `${mode}.example`, docsUrl: `https://${mode}.example/docs`, endpointUrl: `https://${mode}.example/mcp`, ...extra }, cfg);
}

test('JSON válasz: protocol-verified, munkamenettel és lezárással', async (t) => {
  const r = await probe(t, 'json');
  assert.equal(r.endpoint.ok, 'protocol-verified');
  assert.equal(r.endpoint.protocolVersion, '2025-06-18');
  assert.deepEqual(r.endpoint.tools.map((x) => x.name), ['kereses']);
  assert.deepEqual([r.docs.title, r.docs.description, r.docs.lang, r.docs.mentionsMcp], ['Példa & Társa', 'Leírás', 'hu', true]);
  const own = seen.filter((s) => s.mode === 'json');
  const list = own.find((s) => s.method === 'tools/list');
  assert.equal(list.headers['mcp-session-id'], 's1');
  assert.equal(list.headers['mcp-protocol-version'], '2025-06-18');
  assert.ok(own.some((s) => s.http === 'DELETE'));
  assert.ok(own.every((s) => s.headers['user-agent'] === cfg.userAgent));
});

test('nyitva maradó SSE folyamból is kiolvassa a választ', async (t) => {
  assert.equal((await probe(t, 'sse')).endpoint.ok, 'protocol-verified');
});

test('lapozott eszközlista', async (t) => {
  assert.deepEqual((await probe(t, 'lapoz')).endpoint.tools.map((x) => x.name), ['kereses', 'masodik']);
});

test('kézfogás nélküli (2026-07-28) szerver', async (t) => {
  const { endpoint } = await probe(t, 'modern');
  assert.deepEqual([endpoint.ok, endpoint.protocolVersion, endpoint.serverInfo.name], ['protocol-verified', MODERN, 'uj']);
  assert.equal(seen.filter((s) => s.mode === 'modern').at(-1).headers['mcp-method'], 'tools/list');
});

test('401: OAuth metaadattal auth-verified, anélkül nem', async (t) => {
  const { endpoint } = await probe(t, 'oauth');
  assert.deepEqual([endpoint.ok, endpoint.auth], ['auth-verified', 'oauth']);
  t.mock.restoreAll();
  assert.deepEqual((await probe(t, 'kulcs')).endpoint, { status: 401, error: 'http-401' });
});

test('túlméretes, hibás és néma válasz sikertelen mérés, nem kivétel', async (t) => {
  for (const [mode, error] of [['nagy', /too-large/], ['sok', /tool count/], ['hibas', /invalid-response/], ['nema', /timeout/]]) {
    const { endpoint } = await probe(t, mode);
    t.mock.restoreAll();
    assert.equal(endpoint.ok, undefined, mode);
    assert.match(endpoint.error, error, mode);
  }
});

test('nem publikus cím és robots-tiltás: nincs kérés', async (t) => {
  const r = await probeServer({ host: 'x', docsUrl: 'https://127.0.0.1/docs', endpointUrl: 'https://10.0.0.1/mcp' }, cfg);
  assert.match(r.docs.error, /SSRF_BLOCKED/);
  assert.match(r.endpoint.error, /SSRF_BLOCKED/);
  assert.match((await probe(t, 'tiltott')).endpoint.error, /robots-disallow/);
  assert.ok(seen.filter((s) => s.mode === 'tiltott').every((s) => s.url === '/robots.txt'));
});

test('a WebMCP és a szkriptben lévő szöveg nem MCP-említés', () => {
  assert.equal(readDocs('<title>WebMCP</title><script>"MCP"</script>').mentionsMcp, false);
  assert.equal(readDocs('<p>MCP-szerver</p>').mentionsMcp, true);
  assert.equal(pickMessage('data: {"id":2}\n\n', 1, true), null);
});

test('eszközhívás sehol nincs, és a verziólista egyezik a web végpontjával', () => {
  const root = path.join(__dirname, '..', '..');
  const files = ['prober/src/mcp', 'prober/bin', 'web/src', 'web/scripts', 'ops']
    .flatMap((d) => fs.readdirSync(path.join(root, d), { recursive: true }).map((f) => path.join(root, d, f)))
    .filter((f) => fs.statSync(f).isFile());
  const needle = ['tools', 'call'].join('/');
  for (const f of files) assert.ok(!fs.readFileSync(f, 'utf8').includes(needle), f);
  assert.ok(seen.every((s) => s.method !== needle));
  const src = fs.readFileSync(path.join(root, 'web/functions/mcp.ts'), 'utf8').match(/VERSIONS = (\[[^\]]+\])/)[1];
  assert.deepEqual(JSON.parse(src.replaceAll("'", '"')), VERSIONS);
});

const at = (day) => new Date(Date.UTC(2026, 0, day)).toISOString();
const good = { finalUrl: 'https://a.example/docs', status: 200, title: 'A', description: null, lang: 'hu', mentionsMcp: true };
const result = (day, docs, endpoint) => ({ host: 'a.example', docsUrl: 'https://a.example/docs', endpointUrl: 'https://a.example/mcp', probedAt: at(day), docs, endpoint });
const live = (...names) => ({ ok: 'protocol-verified', status: 200, auth: 'none', protocolVersion: '2025-11-25', serverInfo: {}, tools: validateTools(names.map((name) => ({ name }))) });

test('állapot: a bizonytalan mérés nem ront, a bizonyított eltűnés igen', () => {
  let row = nextRow(undefined, result(1, good, live('x')), 'r');
  assert.deepEqual([row.level, row.first_ok_at, row.miss_streak], ['protocol-verified', at(1), 0]);
  row = nextRow(row, result(8, good, { error: 'timeout' }), 'r');
  assert.deepEqual([row.level, row.auth, row.endpoint_ok_at], ['protocol-verified', 'none', at(1)]);
  assert.equal(nextRow(row, result(22, good, { error: 'timeout' }), 'r').level, 'documented');
  assert.equal(nextRow(row, result(9, good, { status: 404, error: 'http-404' }), 'r').level, 'documented');
  const down = nextRow(row, result(9, { error: 'timeout' }, { error: 'timeout' }), 'r');
  assert.deepEqual([down.level, down.miss_streak, down.last_ok_at], ['protocol-verified', 0, at(8)]);
  const gone = { ...good, mentionsMcp: false };
  row = nextRow(row, result(15, gone, { status: 404, error: 'http-404' }), 'r');
  assert.deepEqual([row.level, row.miss_streak], ['protocol-verified', 1]);
  row = nextRow(row, result(22, gone, { status: 404, error: 'http-404' }), 'r');
  assert.deepEqual([row.level, row.miss_streak], [null, 2]);
});

test('tárolás: eltűnt eszköz lezárul, nem törlődik', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-'));
  const sink = new SqliteSink(path.join(dir, 't.sqlite'));
  try {
    const store = new McpStore(sink);
    sink.startRun({ runId: 'r', tier: 'mcp', seeded: 1 });
    store.save(result(1, good, live('a', 'b')), 'r');
    store.save(result(8, good, live('b')), 'r');
    store.save(result(9, good, { error: 'timeout' }), 'r');
    const [s] = store.snapshot().servers;
    assert.deepEqual([s.toolCount, s.tools.map((x) => [x.name, x.removedAt])], [1, [['a', at(8)], ['b', null]]]);
    assert.equal(sink.runSummary('r').domains_probed, 3);
  } finally { sink.close(); fs.rmSync(dir, { recursive: true }); }
});
