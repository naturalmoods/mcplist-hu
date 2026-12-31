// Magyar jelöltek a hivatalos MCP jegyzékből (registry.modelcontextprotocol.io).
// A jegyzékbe bárki írhat: minden mező idegen szöveg, csak ellenőrizve és kódrészletként adjuk tovább.
'use strict';

const API = 'https://registry.modelcontextprotocol.io/v0/servers';
const MAX_BYTES = 8 * 1024 * 1024; // egy oldal (100 tétel) ennél jóval kisebb
const MAX_PAGES = 1000;
const MAX_LISTED = 60; // a GitHub 65 536 karakternél hosszabb PR-leírást nem fogad el
// Kódtárhely nem a szolgáltató webhelye: ilyen címmel a tétel csak a listára kerül.
const CODE_HOSTS = ['github.com', 'gitlab.com', 'npmjs.com', 'pypi.org'];

const str = (v) => (typeof v === 'string' ? v : '');
const bare = (host) => host.replace(/^www\./, '');

/** Ellenőrzött https cím, vagy null. Sablonos ({tenant}) és felhasználónevet tartalmazó címet nem fogadunk el. */
function httpsUrl(v) {
  if (/[{}\s]/.test(str(v))) return null;
  try {
    const u = new URL(v);
    return u.protocol === 'https:' && !u.username && !u.password ? u : null;
  } catch { return null; }
}

const hostOf = (v) => { try { return bare(new URL(v).hostname); } catch { return ''; } };

function isHungarian({ name, title, description, websiteUrl, remotes }) {
  return name.toLowerCase().startsWith('hu.')
    || [websiteUrl, ...remotes].some((u) => hostOf(u).endsWith('.hu'))
    || /magyar|hungar|budapest/i.test(`${name} ${title} ${description}`);
}

/** A jegyzék egy sora egyszerű alakban, vagy null, ha hibás vagy már törölték. */
function parseItem(item) {
  const s = item?.server;
  if (!s || !str(s.name) || item._meta?.['io.modelcontextprotocol.registry/official']?.status === 'deleted') return null;
  return {
    name: s.name, title: str(s.title), description: str(s.description), websiteUrl: str(s.websiteUrl),
    remotes: (Array.isArray(s.remotes) ? s.remotes : []).map((r) => str(r?.url)).filter(Boolean),
  };
}

/** Az új magyar jelöltek, szolgáltatónként egyszer. A `host` csak akkor van kitöltve, ha a tétel felvehető a katalógusba. */
function candidates(items, entries) {
  const seen = new Set(entries.flatMap((e) => [bare(e.host), hostOf(e.docsUrl), hostOf(e.endpointUrl)]).filter(Boolean));
  const urls = new Set(entries.map((e) => e.endpointUrl).filter(Boolean));
  const out = [];
  for (const s of items.map(parseItem)) {
    if (!s || !isHungarian(s)) continue;
    const site = httpsUrl(s.websiteUrl);
    const endpoint = s.remotes.map(httpsUrl).find(Boolean) ?? null;
    const own = site && !CODE_HOSTS.includes(bare(site.hostname)) ? bare(site.hostname) : null;
    // Közös tárhelyen (pl. smithery.ai) több szolgáltató végpontja osztozhat egy hoston: ott a teljes cím számít.
    if (seen.has(own ?? (endpoint && bare(endpoint.hostname))) || urls.has(endpoint?.href)) continue;
    if (own) seen.add(own);
    if (endpoint) urls.add(endpoint.href);
    out.push({ ...s, host: own && endpoint ? own : null, docsUrl: site?.href ?? null, endpointUrl: endpoint?.href ?? null });
  }
  return out;
}

async function readPage(url, { userAgent, timeoutMs = 30000 }) {
  const res = await fetch(url, { headers: { accept: 'application/json', 'user-agent': userAgent }, redirect: 'error', signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const chunks = [];
  let size = 0;
  for await (const c of res.body) {
    if ((size += c.length) > MAX_BYTES) throw new Error('túl nagy válasz');
    chunks.push(c);
  }
  const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if (!Array.isArray(data?.servers)) throw new Error('a válaszban nincs servers lista');
  return data;
}

/** Minden `since` óta frissült tétel. Bármelyik oldal hibája az egész lekérést elbuktatja, így nem marad ki semmi. */
async function fetchUpdated(since, { api = API, ...opts }) {
  const items = [];
  const cursors = new Set();
  let cursor = null;
  do {
    const url = new URL(api);
    url.search = new URLSearchParams({ limit: '100', version: 'latest', updated_since: since, ...(cursor && { cursor }) });
    const data = await readPage(url, opts);
    items.push(...data.servers);
    cursor = data.metadata?.nextCursor || null;
    if (cursor && (typeof cursor !== 'string' || cursors.has(cursor) || cursors.size >= MAX_PAGES)) throw new Error('hibás lapozás');
    cursors.add(cursor);
  } while (cursor);
  return items;
}

/** Kódrészletben a GitHub nem értelmez Markdownt, HTML-t, linket és @említést; kitörni csak backtickkel lehetne. */
function code(v, max = 200) {
  const text = [...str(v).replace(/[\s\p{C}`]+/gu, ' ').trim()].slice(0, max).join('');
  return text ? `\`${text}\`` : 'nincs';
}

function report(list) {
  if (!list.length) return 'Nincs új magyar jelölt.';
  const lines = list.slice(0, MAX_LISTED).map((c) => [
    `- ${code(c.title || c.name)} (${c.added ? 'felvéve, review' : c.host ? 'nem sikerült felvenni, ok a naplóban' : 'csak a listán'})`,
    `  - név: ${code(c.name)}`, `  - leírás: ${code(c.description)}`,
    `  - webhely: ${code(c.websiteUrl)}`, `  - végpont: ${code(c.endpointUrl ?? c.remotes[0])}`,
  ].join('\n'));
  if (list.length > MAX_LISTED) lines.push(`- és még ${list.length - MAX_LISTED} jelölt`);
  return lines.join('\n');
}

module.exports = { candidates, code, fetchUpdated, report };
