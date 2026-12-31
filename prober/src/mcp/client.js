// MCP kliens a felderítéshez: kézfogás és eszközlista, semmi más. Eszközt SOHA nem hívunk,
// ezért itt nincs is rá függvény (test/mcp-probe.test.js ellenőrzi).
//
// Két protokollkorszak van. 2025-11-25-ig `initialize` → `notifications/initialized` →
// `tools/list`, opcionális Mcp-Session-Id-vel. A 2026-07-28-as változat állapotmentes:
// nincs kézfogás, minden kérés magában hordja a verziót. A magyar szerverek többsége
// a régit beszéli, ezért azzal kezdünk, és csak protokollszintű elutasításnál váltunk.
'use strict';

const { get } = require('../httpx');
const { validateTools } = require('../tools');

// Ugyanaz a lista, mint a web/functions/mcp.ts VERSIONS tömbje (teszt őrzi).
const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const MODERN = '2026-07-28';
const MAX_BYTES = 2 * 1024 * 1024 + 64 * 1024; // az eszköz-metaadat plafonja és a JSON-RPC boríték
const MAX_PAGES = 10;

class McpError extends Error {
  constructor(message, { status = null, conclusive = false, headers = {} } = {}) {
    super(message);
    this.status = status;
    this.conclusive = conclusive;
    this.headers = headers;
  }
}

// Az SSE-törzsből a kért azonosítójú válasz. A szerver előtte értesítést is küldhet.
function pickMessage(text, id, sse) {
  const bodies = sse
    ? text.split(/\r?\n\r?\n/).slice(0, -1).map((ev) => ev.split(/\r?\n/)
      .filter((l) => l.startsWith('data:')).map((l) => l.slice(5).replace(/^ /, '')).join('\n'))
    : [text];
  for (const body of bodies) {
    if (!body.trim()) continue;
    let msg;
    try { msg = JSON.parse(body); } catch { continue; }
    for (const m of Array.isArray(msg) ? msg : [msg]) {
      if (m && typeof m === 'object' && (m.id === id || (m.error && m.id == null))) return m;
    }
  }
  return null;
}

class McpClient {
  constructor(url, cfg) {
    this.url = url;
    this.cfg = cfg;
    this.nextId = 1;
    this.headers = {};
  }

  async post(method, params, { notification = false, headers = {} } = {}) {
    const id = notification ? undefined : this.nextId++;
    const body = JSON.stringify({ jsonrpc: '2.0', id, method, params });
    // Az SSE-folyam nyitva maradhat a válasz után: amint megvan az üzenetünk, bontunk.
    const until = (raw) => /\r?\n\r?\n$/.test(raw.slice(-4)) && pickMessage(raw, id, true) !== null;
    const res = await get(this.url, {
      method: 'POST',
      body,
      headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body), ...this.headers, ...headers },
      accept: 'application/json, text/event-stream',
      userAgent: this.cfg.userAgent,
      timeoutMs: this.cfg.mcpTimeoutMs,
      lookup: this.cfg.lookup,
      cap: MAX_BYTES,
      keepErrorBody: true,
      until: notification ? null : until,
      maxRedirects: 2,
    });
    const meta = { status: res.status, headers: res.headers || {} };
    if (res.truncated) throw new McpError('response-too-large', meta);
    if (res.error || res.status == null) throw new McpError(res.error || 'no-response', meta);
    if (res.url) this.url = res.url;
    if (notification) return null;
    const sse = /text\/event-stream/i.test(meta.headers['content-type'] || '');
    const msg = pickMessage(sse ? `${res.text}\n\n` : res.text || '', id, sse);
    // 401-nél a törzs is lehet JSON-RPC hiba; a hitelesítés a státuszból derül ki.
    if (res.status === 401) throw new McpError('http-401', meta);
    if (msg && msg.error) throw new McpError(`rpc-${Number(msg.error.code) || 'error'}`, { ...meta, conclusive: true });
    if (res.status >= 300) throw new McpError(`http-${res.status}`, meta);
    if (!msg || !msg.result || typeof msg.result !== 'object') throw new McpError('invalid-response', meta);
    return { result: msg.result, ...meta };
  }

  async listAll(params = {}, headers = {}) {
    const raw = [];
    let cursor;
    for (let page = 0; ; page++) {
      if (page === MAX_PAGES) throw new McpError('too-many-pages');
      const res = await this.post('tools/list', cursor ? { ...params, cursor } : params, { headers });
      if (!Array.isArray(res.result.tools)) throw new McpError('invalid-response', res);
      raw.push(...res.result.tools);
      cursor = typeof res.result.nextCursor === 'string' && res.result.nextCursor ? res.result.nextCursor : null;
      if (!cursor) return { tools: validateTools(raw), result: res.result, status: res.status };
    }
  }

  async legacy() {
    const init = await this.post('initialize', {
      protocolVersion: VERSIONS[0], capabilities: {}, clientInfo: { name: 'mcplist.hu', version: '0.1' },
    });
    const version = init.result.protocolVersion;
    if (!VERSIONS.includes(version)) throw new McpError('unsupported-protocol', init);
    this.headers['mcp-protocol-version'] = version;
    const session = init.headers['mcp-session-id'];
    if (session) this.headers['mcp-session-id'] = session;
    try {
      await this.post('notifications/initialized', undefined, { notification: true });
      const list = await this.listAll();
      return { version, serverInfo: init.result.serverInfo, tools: list.tools, status: list.status };
    } finally {
      // A munkamenet udvarias lezárása; 405 is szabályos válasz, az eredmény nem érdekel.
      if (session) {
        await get(this.url, {
          method: 'DELETE', headers: this.headers, userAgent: this.cfg.userAgent,
          timeoutMs: 5000, lookup: this.cfg.lookup, maxRedirects: 0,
        });
      }
    }
  }

  async modern() {
    const _meta = {
      'io.modelcontextprotocol/protocolVersion': MODERN,
      'io.modelcontextprotocol/clientInfo': { name: 'mcplist.hu', version: '0.1' },
      'io.modelcontextprotocol/clientCapabilities': {},
    };
    this.headers = {};
    const list = await this.listAll({ _meta }, { 'mcp-protocol-version': MODERN, 'mcp-method': 'tools/list' });
    return {
      version: MODERN, tools: list.tools, status: list.status,
      serverInfo: list.result._meta?.['io.modelcontextprotocol/serverInfo'],
    };
  }

  async discover() {
    try {
      return await this.legacy();
    } catch (err) {
      const legacyMissing = err instanceof McpError && (err.status === 400 || err.conclusive) && err.status !== 401;
      if (!legacyMissing) throw err;
      try { return await this.modern(); }
      catch (modernErr) { throw modernErr.status === 401 ? modernErr : err; }
    }
  }
}

module.exports = { McpClient, McpError, pickMessage, VERSIONS, MODERN };
