#!/usr/bin/env node
// Az MCP mérések kiírása a snapshot/ alá. Formátum: snapshot/README.md.
// Használat: node bin/mcp-export.js [--out <könyvtár>]
'use strict';

const fs = require('fs');
const path = require('path');
const { loadConfig } = require('../src/config');
const { SqliteSink } = require('../src/sinks/sqlite');
const { McpStore } = require('../src/mcp/store');

const outIdx = process.argv.indexOf('--out');
const OUT = outIdx >= 0 ? process.argv[outIdx + 1] : path.join(__dirname, '..', '..', 'snapshot');
const dir = path.join(OUT, 'servers');

const sink = new SqliteSink(loadConfig().dbPath);
const snap = new McpStore(sink).snapshot();
sink.close();

const write = (file, data) => fs.writeFileSync(file, `${JSON.stringify(data, null, 1)}\n`);
fs.mkdirSync(dir, { recursive: true });
const stale = new Set(fs.readdirSync(dir).filter((f) => f.endsWith('.json')));
for (const s of snap.servers) { stale.delete(`${s.host}.json`); write(path.join(dir, `${s.host}.json`), s); }
for (const f of stale) fs.unlinkSync(path.join(dir, f));
write(path.join(OUT, 'index.json'), { ...snap, servers: snap.servers.map(({ tools, ...s }) => s) });
console.log(`snapshot: ${snap.servers.length} szolgáltató, ${snap.servers.reduce((n, s) => n + s.toolCount, 0)} eszköz → ${path.relative(process.cwd(), OUT)}`);
