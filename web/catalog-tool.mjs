#!/usr/bin/env node
// Jelentés: node catalog-tool.mjs
// Új jelölt: node catalog-tool.mjs --add <host> --docs <url> [--endpoint <url>]   (review állapotban)
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { problems, readCatalog, readMeasured } from './src/lib/catalog.ts';

const FILE = process.env.CATALOG_FILE ?? 'src/data/catalog.json';
const SNAP = `${process.env.SNAPSHOT_DIR ?? '../snapshot'}/servers`;
const { values } = parseArgs({ options: { add: { type: 'string' }, docs: { type: 'string' }, endpoint: { type: 'string' } } });
const entries = readCatalog(FILE);

if (values.add) {
  const entry = {
    host: values.add, docsUrl: values.docs ?? '', endpointUrl: values.endpoint ?? null, entityType: 'product', sourceType: 'official',
    officialBasis: null, ownProduct: false, displayName: null, description: null, category: null, huRelevance: null,
    state: 'review', stateNote: 'Új jelölt: mérés és kurálás előtt.',
  };
  const errors = problems(entry, null);
  if (entries.some((e) => e.host === entry.host)) errors.push(`${entry.host}: már a katalógusban van`);
  if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
  entries.push(entry);
  entries.sort((a, b) => a.host.localeCompare(b.host, 'en'));
  writeFileSync(FILE, `${JSON.stringify({ ...JSON.parse(readFileSync(FILE, 'utf8')), entries }, null, 2)}\n`);
  console.log(`Felvéve review állapotban: ${entry.host}`);
} else {
  const hosts = new Set(entries.map((e) => e.host));
  const measured = existsSync(SNAP) ? readdirSync(SNAP).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)) : [];
  const show = (title, list) => { console.log(`${title}: ${list.length}`); for (const x of list) console.log(`  - ${x}`); };
  show('Publikált', entries.filter((e) => e.state === 'published').map((e) => e.host));
  show('Felülvizsgálandó', entries.filter((e) => e.state === 'review').map((e) => `${e.host}: ${e.stateNote}`));
  show('Mért, de nincs a katalógusban', measured.filter((h) => !hosts.has(h)));
  show('Katalógusban van, de nincs mérése', entries.filter((e) => !readMeasured(e.host, SNAP.slice(0, -'/servers'.length))).map((e) => e.host));
  show('Hiba', entries.flatMap((e) => problems(e, readMeasured(e.host, SNAP.slice(0, -'/servers'.length)))));
}
