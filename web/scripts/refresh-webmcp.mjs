#!/usr/bin/env node
// A testvéroldal publikált tételeinek helyi másolata a kereszthivatkozásokhoz (src/data/webmcp.json).
// A heti mérés futtatja. Hibánál nem ír semmit, a régi másolat marad.
import { writeFileSync } from 'node:fs';

const res = await fetch('https://webmcp.hu/katalogus.json', { signal: AbortSignal.timeout(20_000) });
if (!res.ok) throw new Error(`HTTP ${res.status}`);
const { sites } = await res.json();
if (!Array.isArray(sites) || !sites.length || sites.some((s) => typeof s.host !== 'string')) throw new Error('ismeretlen vagy üres katalógus');
const entries = sites.map(({ host, aliases, description }) => ({ host, aliases, description, state: 'published' }));
writeFileSync(new URL('../src/data/webmcp.json', import.meta.url), `${JSON.stringify({ version: 1, entries }, null, 1)}\n`);
console.log(`webmcp.hu: ${entries.length} publikált tétel`);
