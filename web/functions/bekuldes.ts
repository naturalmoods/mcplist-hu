// Szolgáltatás beküldése (POST /bekuldes) — a /bekuldes űrlapja ide küld. `bekuldes-mcp` címkés GitHub
// issue-t nyit, amelyet kézzel nézünk át. A GET a statikus /bekuldes oldalra esik át. Személyes adatot
// (IP, e-mail) nem tárolunk. Spam ellen: honeypot, és ugyanarra a címre nem nyitunk második issue-t.
export type Ctx = { request: Request; env: { GITHUB_TOKEN?: string } };
type Target = {
  label: string;
  body: string;
  /** Az issue címe a beírt értékből; null = értelmezhetetlen cím. */
  title: (input: string) => string | null;
  /** Ennyi nyitott beküldésnél többet nem fogadunk. */
  maxOpen?: number;
};

const REPO = 'naturalmoods/mcplist-hu';
const MAX_BODY_BYTES = 2048;
const GITHUB_TIMEOUT_MS = 10_000;
const HOST = /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/;
const RESERVED_TLDS = new Set([
  'arpa', 'corp', 'example', 'home', 'internal', 'intranet', 'invalid', 'lan', 'local', 'localdomain', 'localhost', 'onion', 'test',
]);
const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Cache-Control': 'no-store',
};

const back = (request: Request, result: 'koszonjuk' | 'hibas-cim' | 'hiba') =>
  new Response(null, {
    status: 303,
    headers: { ...SECURITY_HEADERS, Location: new URL(`/bekuldes#${result}`, request.url).toString() },
  });

// „pelda.hu”, „https://www.pelda.hu/akarmi” → URL ellenőrzött hosttal; minden más → null.
export function parseUrl(input: string): URL | null {
  const value = input.trim();
  if (!value || value.length > 300) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`);
    if (!['http:', 'https:'].includes(url.protocol) || url.port || url.username || url.password) return null;
    const host = url.hostname.replace(/\.$/, '');
    if (!HOST.test(host)) return null;
    const tld = host.slice(host.lastIndexOf('.') + 1);
    if (RESERVED_TLDS.has(tld)) return null;
    url.hostname = host;
    return url;
  } catch {
    return null;
  }
}

// A leírás oldalának címe kell, nem csak a host. A lekérdezést és a horgonyt eldobjuk, titok is lehet benne.
export function docsAddress(input: string): string | null {
  const url = parseUrl(input);
  if (!url) return null;
  const address = url.hostname + url.pathname.replace(/\/+$/, '');
  return address.length <= 250 ? address : null; // a GitHub 256 karakternél vágja el a címet
}

function isSameOrigin(request: Request): boolean {
  const expected = new URL(request.url).origin;
  const secFetchSite = request.headers.get('Sec-Fetch-Site');
  if (secFetchSite && secFetchSite !== 'same-origin') return false;
  const origin = request.headers.get('Origin');
  if (origin !== null && origin !== expected) return false;
  const referer = request.headers.get('Referer');
  if (referer !== null) {
    try {
      if (new URL(referer).origin !== expected) return false;
    } catch {
      return false;
    }
  }
  return true;
}

async function readUrlEncodedBody(request: Request): Promise<URLSearchParams | null> {
  const reader = request.body?.getReader();
  if (!reader) return null;
  try {
    const decoder = new TextDecoder('utf-8', { fatal: true });
    let bytes = 0;
    let text = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_BODY_BYTES) {
        await reader.cancel().catch(() => {});
        return null;
      }
      text += decoder.decode(value, { stream: true });
    }
    return new URLSearchParams(text + decoder.decode());
  } catch {
    await reader.cancel().catch(() => {});
    return null;
  } finally {
    reader.releaseLock();
  }
}

export async function submit({ request, env }: Ctx, target: Target): Promise<Response> {
  if (!isSameOrigin(request)) {
    await request.body?.cancel().catch(() => {});
    return new Response('Forbidden', { status: 403, headers: SECURITY_HEADERS });
  }
  const contentType = request.headers.get('Content-Type')?.split(';')[0]?.trim().toLowerCase();
  if (contentType !== 'application/x-www-form-urlencoded') {
    await request.body?.cancel().catch(() => {});
    return back(request, 'hibas-cim');
  }
  // A böngésző az urlencoded űrlapot mindig Content-Lengthszel küldi; a chunkolt és a túlméretes törzset is elutasítjuk.
  const length = Number(request.headers.get('Content-Length'));
  if (!Number.isFinite(length) || length <= 0 || length > MAX_BODY_BYTES) {
    await request.body?.cancel().catch(() => {});
    return back(request, 'hibas-cim');
  }
  const form = await readUrlEncodedBody(request);
  if (!form) return back(request, 'hibas-cim');
  // Honeypot: a látható űrlapon nincs kitöltve; a robotnak úgy teszünk, mintha sikerült volna.
  if (form.get('hp_uzenet') || form.get('web')) return back(request, 'koszonjuk');
  const title = target.title(String(form.get('oldal') ?? ''));
  if (!title) return back(request, 'hibas-cim');
  if (!env.GITHUB_TOKEN) return back(request, 'hiba');

  const headers = {
    Authorization: `Bearer ${env.GITHUB_TOKEN}`,
    Accept: 'application/vnd.github+json',
    'User-Agent': 'mcplist.hu-bekuldes',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  // Már sorban álló címet nem nyitunk újra; ha a lista nem jön le, inkább nyitunk.
  const queued = await fetch(`https://api.github.com/repos/${REPO}/issues?labels=${target.label}&state=open&per_page=100`, {
    headers,
    signal: AbortSignal.timeout(GITHUB_TIMEOUT_MS),
  })
    .then((r) => (r.ok ? r.json() : []))
    .catch(() => []);
  if (Array.isArray(queued)) {
    if (queued.some((issue: { title?: string }) => issue.title === title)) return back(request, 'koszonjuk');
    if (target.maxOpen && queued.length >= target.maxOpen) return back(request, 'hiba');
  }

  const res = await fetch(`https://api.github.com/repos/${REPO}/issues`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ title, body: target.body, labels: [target.label] }),
    signal: AbortSignal.timeout(GITHUB_TIMEOUT_MS),
  }).catch(() => null);
  return back(request, res?.ok ? 'koszonjuk' : 'hiba');
}

// Nincs zónaszintű rate limit, ezért a nyitott beküldések száma a felső korlát.
export const onRequestPost = (ctx: Ctx): Promise<Response> =>
  submit(ctx, { label: 'bekuldes-mcp', body: 'Beküldve az mcplist.hu/bekuldes űrlapon. Kézi átnézésre vár.', title: docsAddress, maxOpen: 100 });
