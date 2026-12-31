// Egy szolgáltató mérése: dokumentációs oldal, majd (ha van) a végpont.
'use strict';

const { get } = require('../httpx');
const { checkRobots } = require('../robots');
const { makeSelfScrubber } = require('../scrub');
const { McpClient } = require('./client');

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (s) => s.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|([a-z]+));/gi, (all, hex, dec, name) => {
  if (name) return ENTITIES[name.toLowerCase()] ?? all;
  const code = hex ? parseInt(hex, 16) : Number(dec);
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
});
const tidy = (s, max) => (s ? decode(s).replace(/\s+/g, ' ').trim().slice(0, max) || null : null);

function attr(tag, name) {
  const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
  return m ? m[1] ?? m[2] ?? m[3] : null;
}

// „MCP” önálló szóként: a „WebMCP” más technológia, nem számít.
const MENTIONS = /(?<![\p{L}\p{N}])MCP(?![\p{L}\p{N}])|Model Context Protocol/u;

function readDocs(html) {
  const metas = html.match(/<meta\s[^>]*>/gi) || [];
  const meta = (key) => {
    const tag = metas.find((t) => (attr(t, 'name') || attr(t, 'property') || '').toLowerCase() === key);
    return tag ? attr(tag, 'content') : null;
  };
  const title = tidy(html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1], 300);
  const description = tidy(meta('description') || meta('og:description'), 1000);
  const text = decode(html.replace(/<(script|style|svg)\b[\s\S]*?<\/\1\s*>/gi, ' ').replace(/<[^>]*>/g, ' '));
  return {
    title, description,
    lang: tidy(attr(html.match(/<html\s[^>]*>/i)?.[0] || '', 'lang'), 35),
    mentionsMcp: MENTIONS.test(`${title || ''} ${description || ''} ${text}`),
  };
}

async function probeDocs(url, cfg) {
  const robots = await checkRobots(url, cfg);
  if (!robots.allowed) return { error: robots.reason };
  const res = await get(url, {
    userAgent: cfg.userAgent, timeoutMs: cfg.prefilterTimeoutMs, lookup: cfg.lookup,
    accept: 'text/html,*/*', cap: 2 * 1024 * 1024,
    // A visszaírt saját User-Agent („MCPListHU…”, mcplist) nem bizonyíték.
    scrub: makeSelfScrubber(cfg.userAgent, 'mcplist'),
  });
  if (res.error || !res.text) return { status: res.status, error: res.error || 'empty' };
  return { status: res.status, finalUrl: res.url, ...readDocs(res.text) };
}

// RFC 9728: a WWW-Authenticate által megadott, vagy a jól ismert helyen lévő metaadat.
async function hasOauthMetadata(endpoint, wwwAuthenticate, cfg) {
  const base = new URL(endpoint);
  const path = base.pathname === '/' ? '' : base.pathname.replace(/\/$/, '');
  const urls = new Set();
  const hinted = String(wwwAuthenticate || '').match(/resource_metadata\s*=\s*"([^"]+)"/i)?.[1];
  // A fejléc idegen szöveg: csak ugyanazon a hoston követjük.
  try { if (hinted && new URL(hinted).protocol === 'https:' && new URL(hinted).host === base.host) urls.add(new URL(hinted).href); } catch { /* hibás URL */ }
  urls.add(new URL(`/.well-known/oauth-protected-resource${path}`, base).href);
  urls.add(new URL('/.well-known/oauth-protected-resource', base).href);
  for (const url of urls) {
    const res = await get(url, {
      userAgent: cfg.userAgent, timeoutMs: cfg.mcpTimeoutMs, lookup: cfg.lookup, accept: 'application/json', cap: 64 * 1024,
    });
    if (res.error || !res.text) continue;
    try {
      const meta = JSON.parse(res.text);
      if (typeof meta.resource === 'string' && Array.isArray(meta.authorization_servers) && meta.authorization_servers.length) return true;
    } catch { /* nem JSON */ }
  }
  return false;
}

async function probeEndpoint(url, cfg) {
  const robots = await checkRobots(url, cfg);
  if (!robots.allowed) return { error: robots.reason };
  try {
    const found = await new McpClient(url, cfg).discover();
    const info = found.serverInfo && typeof found.serverInfo === 'object' ? found.serverInfo : {};
    const text = (v) => (typeof v === 'string' ? v.slice(0, 300) : null);
    return {
      ok: 'protocol-verified', status: found.status, auth: 'none', protocolVersion: found.version, tools: found.tools,
      serverInfo: { name: text(info.name), title: text(info.title), version: text(info.version) },
    };
  } catch (err) {
    if (err.status === 401) {
      const oauth = await hasOauthMetadata(url, err.headers['www-authenticate'], cfg);
      return oauth ? { ok: 'auth-verified', status: 401, auth: 'oauth' } : { status: 401, error: 'http-401' };
    }
    return { status: err.status ?? null, error: String(err.message).slice(0, 120) };
  }
}

async function probeServer(target, cfg) {
  const docs = await probeDocs(target.docsUrl, cfg);
  const endpoint = target.endpointUrl ? await probeEndpoint(target.endpointUrl, cfg) : null;
  return { ...target, probedAt: new Date().toISOString(), docs, endpoint };
}

module.exports = { probeServer, readDocs };
