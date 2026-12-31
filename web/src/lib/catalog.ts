// A kurált katalógus (src/data/catalog.json) és a nyers mérés (../snapshot) itt találkozik.
// Publikálni csak érvényes bejegyzést lehet: hibánál a build megáll.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const CATALOG_FILE = process.env.CATALOG_FILE ?? join(process.cwd(), 'src', 'data', 'catalog.json');
const SNAPSHOT_DIR = process.env.SNAPSHOT_DIR ?? join(process.cwd(), '..', 'snapshot');
/** A webmcp.hu publikált tételeinek másolata (scripts/refresh-webmcp.mjs) a kereszthivatkozáshoz és a leírások összevetéséhez. Hiányozhat. */
const WEBMCP_CATALOG_FILE = process.env.WEBMCP_CATALOG_FILE ?? join(process.cwd(), 'src', 'data', 'webmcp.json');

export const CATEGORIES = [
  'Számlázás és pénzügy',
  'CRM és vállalatirányítás',
  'Vásárlás és árverés',
  'Marketing',
  'Időpontfoglalás',
  'Jog és közügyek',
  'Egészség és gondoskodás',
  'Oktatás',
  'Közlekedés',
  'Otthon és energia',
  'Kultúra és hit',
  'Informatika',
  'Keresés és tudakozó',
] as const;

export type Level = 'documented' | 'auth-verified' | 'protocol-verified';

export type Entry = {
  host: string;
  docsUrl: string;
  endpointUrl: string | null;
  entityType: 'product' | 'gateway';
  sourceType: string;
  officialBasis: string | null;
  ownProduct: boolean;
  displayName: string | null;
  description: string | null;
  category: string | null;
  huRelevance: { basis: string; evidence: string[] } | null;
  state: 'published' | 'review';
  stateNote: string | null;
  /** A publikálás napja (ÉÉÉÉ-HH-NN). Publikált tételnél kötelező. */
  publishedAt?: string;
  /** A kereső ezekben is keres, de a lap nem mutatja. */
  keywords?: string[];
  /** Példakérdés a sorban; csak akkor látszik, ha a megnevezett eszköz él a mérésben (lásd shownExample). */
  example?: { question: string; tool: string };
  /** Kell-e fiók vagy kulcs, a szolgáltató leírása szerint. Nyilvános eszközlistánál akkor kell, ha a használathoz mégis be kell lépni (lásd accountNeed). */
  account?: 'none' | 'required';
};

export type Tool = { name: string; title: string | null; description: string | null; firstSeenAt: string; removedAt: string | null };

export type Measured = {
  host: string;
  docs: { url: string; finalUrl: string | null; httpStatus: number | null; title: string | null; description: string | null; lang: string | null; mentionsMcp: boolean };
  endpointUrl: string | null;
  transport: string | null;
  auth: 'none' | 'oauth' | 'api-key' | 'unknown';
  level: Level | null;
  serverInfo: { name: string | null; title: string | null; version: string | null } | null;
  protocolVersion: string | null;
  toolCount: number;
  firstSeenAt: string;
  lastProbeAt: string;
  firstOkAt: string | null;
  lastOkAt: string | null;
  missStreak: number;
  lastError: string | null;
  tools: Tool[];
};

export type Listed = {
  entry: Entry & { displayName: string; description: string; category: string };
  measured: Measured;
  level: Level;
  /** A webmcp.hu adatlapja, ha ott is publikált. */
  webmcpUrl: string | null;
};

export const LEVELS: Record<Level, { label: string; text: string }> = {
  'protocol-verified': {
    label: 'Szabadon elérhető',
    text: 'A szerver válaszolt a mérésünkre, és bejelentkezés nélkül is megmutatta, milyen eszközöket kínál. Egyes műveletekhez ettől még kérhet belépést.',
  },
  'auth-verified': {
    label: 'Belépéssel használható',
    text: 'A szerver válaszolt a mérésünkre, és szabályos bejelentkezést kér. Az eszközeit csak a saját fiókoddal belépve láthatod, mi nem lépünk be.',
  },
  documented: {
    label: 'Leírás alapján',
    text: 'A szolgáltató a saját oldalán leírja az MCP kapcsolatot. Magát a szervert nem tudtuk megmérni, vagy a szolgáltató nem engedi a gépi lekérdezését.',
  },
};

const readJson = (file: string) => JSON.parse(readFileSync(file, 'utf8'));
const HOST = /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/;
const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** A mai nap Budapesten, ÉÉÉÉ-HH-NN alakban. */
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Budapest' }).format(new Date());
const isDay = (s: unknown): s is string => /^\d{4}-\d{2}-\d{2}$/.test(String(s)) && !Number.isNaN(Date.parse(String(s))) && new Date(String(s)).toISOString().startsWith(String(s));
const isHttps = (s: unknown) => { try { return new URL(String(s)).protocol === 'https:'; } catch { return false; } };
const within = (url: string, host: string) => { const h = new URL(url).hostname; return h === host || h.endsWith(`.${host}`); };

export function readCatalog(file = CATALOG_FILE): Entry[] {
  const data = readJson(file);
  if (data.version !== 1 || !Array.isArray(data.entries)) throw new Error(`Ismeretlen katalógusformátum: ${file}`);
  return data.entries;
}

export function readMeasured(host: string, dir = SNAPSHOT_DIR): Measured | null {
  if (!HOST.test(host)) return null;
  const file = join(dir, 'servers', `${host}.json`);
  return existsSync(file) ? readJson(file) : null;
}

type WebmcpEntry = { host: string; aliases?: string[]; state?: string; description?: string | null };
function readWebmcp(): WebmcpEntry[] {
  return existsSync(WEBMCP_CATALOG_FILE) ? readJson(WEBMCP_CATALOG_FILE).entries : [];
}

/** A bejegyzés hibái; üres lista = rendben. */
export function problems(e: Entry, m: Measured | null, webmcp: WebmcpEntry[] = []): string[] {
  const out: string[] = [];
  const need = (ok: unknown, msg: string) => { if (!ok) out.push(`${e.host}: ${msg}`); };
  need(HOST.test(e.host), 'érvénytelen host');
  need(isHttps(e.docsUrl), 'a docsUrl nem https cím');
  need(e.endpointUrl === null || isHttps(e.endpointUrl), 'az endpointUrl nem https cím');
  need(['product', 'gateway'].includes(e.entityType), 'ismeretlen entityType');
  need(['published', 'review'].includes(e.state), 'ismeretlen state');
  need(e.state !== 'review' || e.stateNote?.trim(), 'review állapothoz stateNote kell');
  need(e.keywords === undefined || (Array.isArray(e.keywords) && e.keywords.every((k) => typeof k === 'string' && k.trim())),
    'a keywords csak nem üres szövegekből álló lista lehet');
  const ex: unknown = e.example;
  const exampleOk = ex === undefined || (typeof ex === 'object' && ex !== null && !Array.isArray(ex)
    && ['question', 'tool'].every((k) => { const v = (ex as Record<string, unknown>)[k]; return typeof v === 'string' && v.trim(); }));
  need(exampleOk, 'az example csak nem üres question és tool szövegű objektum lehet');
  need(e.account === undefined || ['none', 'required'].includes(e.account), 'az account csak none vagy required lehet');
  if (e.state !== 'published' || out.length) return out;

  need(e.sourceType === 'official', 'csak hivatalos szerver publikálható');
  need(isDay(e.publishedAt) && e.publishedAt <= today(), 'a publishedAt hiányzik, nem ÉÉÉÉ-HH-NN alakú nap, vagy jövőbeli');
  need(e.displayName?.trim(), 'nincs displayName');
  need(e.description?.trim(), 'nincs description');
  need((CATEGORIES as readonly string[]).includes(e.category ?? ''), `ismeretlen kategória: ${e.category}`);
  need(e.huRelevance?.basis?.trim() && e.huRelevance.evidence?.length, 'nincs huRelevance bizonyíték');
  need(!webmcp.some((w) => w.description && w.description === e.description && [w.host, ...(w.aliases ?? [])].includes(e.host)),
    'a leírás szó szerint egyezik a webmcp.hu leírásával');
  if (!m) return [...out, `${e.host}: nincs mérése a snapshotban`];

  need(m.level && m.level in LEVELS, 'az ellenőrzési szint nem éri el a „documented” szintet');
  need(m.docs.url === e.docsUrl && m.endpointUrl === e.endpointUrl, 'a mérés más címekről készült, mérd újra');
  need(within(m.docs.finalUrl ?? e.docsUrl, e.host) || e.officialBasis?.trim(), 'a dokumentáció idegen domainen van, officialBasis kell');
  const text = `${m.docs.title ?? ''} ${m.docs.description ?? ''}`;
  for (const code of e.huRelevance?.evidence ?? []) {
    const value = code.slice(code.indexOf(':') + 1);
    const ok = code === 'lang:hu' ? /^hu\b/i.test(m.docs.lang ?? '')
      : code.startsWith('text:') ? !!value && text.includes(value)
      : code.startsWith('host:') ? !!value && e.host.includes(value) : false;
    need(ok, `a mérés nem igazolja: ${code}`);
  }
  const known = fold(`${text} ${e.host}`);
  for (const word of fold(e.displayName ?? '').split(/[^\p{L}\p{N}]+/u).filter(Boolean)) {
    need(known.includes(word), `a név „${word}” szava nem szerepel a mért oldalon`);
  }
  return out;
}

/** A sorban mutatandó példakérdés, vagy null. Az adatlap (#43) ezt használhatja. */
export function shownExample(e: Entry, m: Measured): NonNullable<Entry['example']> | null {
  const ex = e.example;
  return ex && m.tools.some((t) => t.name === ex.tool && !t.removedAt) ? ex : null;
}

/** Kell-e fiók a használathoz. A mérés csak azt látja, hogy az eszközlista nyilvános-e, ezért ott a kurált mező felülírja. Null, ha nem ismert. */
export function accountNeed({ entry, level }: Pick<Listed, 'entry' | 'level'>): 'none' | 'required' | null {
  if (level === 'auth-verified') return 'required';
  return entry.account ?? (level === 'protocol-verified' ? 'none' : null);
}

/** Az ellenőrzési szint felirata; a nyilvános eszközlista önmagában nem „szabadon elérhető”, ha a használathoz fiók kell. */
export function levelInfo(item: Pick<Listed, 'entry' | 'level'>): { label: string; text: string } {
  return item.level === 'protocol-verified' && accountNeed(item) === 'required'
    ? { label: LEVELS['auth-verified'].label, text: 'A szerver válaszolt a mérésünkre, és bejelentkezés nélkül is megmutatta, milyen eszközöket kínál. A legtöbbhöz viszont saját fiók kell.' }
    : LEVELS[item.level];
}

/** A legutóbbi publikálási napon felkerült tételek. */
export function newestHosts(entries: Entry[]): Set<string> {
  const published = entries.filter((e) => e.state === 'published');
  const last = published.map((e) => e.publishedAt!).sort().at(-1);
  return new Set(published.filter((e) => e.publishedAt === last).map((e) => e.host));
}

const OTHER = 'Egyéb';
export type Topic = { name: (typeof CATEGORIES)[number] | typeof OTHER; id: string; items: Listed[] };

/** A lista szakaszai. Az egytételes kategória az Egyéb alá kerül, elöl a legtöbb fiók nélkül is használható tétel áll. */
export function topics(items: Listed[]): Topic[] {
  const groups = CATEGORIES.map((name) => ({ name, items: items.filter((i) => i.entry.category === name) }));
  const free = (t: { items: Listed[] }) => t.items.filter((i) => accountNeed(i) === 'none').length;
  const own = groups.filter((g) => g.items.length > 1)
    .sort((a, b) => free(b) - free(a) || b.items.length - a.items.length || a.name.localeCompare(b.name, 'hu'));
  const single = new Set(groups.filter((g) => g.items.length === 1).map((g) => g.items[0]));
  const rest = items.filter((i) => single.has(i));
  return [...own, ...(rest.length ? [{ name: OTHER, items: rest } as const] : [])]
    .map((t) => ({ ...t, id: fold(t.name).replace(/[^a-z]+/g, '-') }));
}

let cache: Listed[] | undefined;
export function listed(): Listed[] {
  if (cache) return cache;
  const entries = readCatalog();
  const webmcp = readWebmcp();
  const hosts = new Set(entries.map((e) => e.host));
  const errors = entries.flatMap((e) => problems(e, readMeasured(e.host), webmcp));
  if (hosts.size !== entries.length) errors.push('ismétlődő host a katalógusban');
  if (errors.length) throw new Error(`Hibás katalógus:\n- ${errors.join('\n- ')}`);
  cache = entries.filter((e) => e.state === 'published').map((entry) => {
    const measured = readMeasured(entry.host)!;
    const twin = webmcp.find((w) => w.state === 'published' && [w.host, ...(w.aliases ?? [])].includes(entry.host));
    return {
      entry: entry as Listed['entry'], measured, level: measured.level!,
      webmcpUrl: twin ? `https://webmcp.hu/info/${twin.host}/` : null,
    };
  }).sort((a, b) => a.entry.displayName.localeCompare(b.entry.displayName, 'hu'));
  return cache;
}

/** Oldalváltáskor a név a kártyáról az adatlap címébe úszik: a két helyen ugyanaz a név kell. */
export const nameTransition = (host: string): string => `view-transition-name: nev-${host.replaceAll('.', '\\.')}`;

export const huDate = (iso: string | null): string =>
  iso ? new Intl.DateTimeFormat('hu-HU', { dateStyle: 'long', timeZone: 'Europe/Budapest' }).format(new Date(iso)) : 'nincs adat';
