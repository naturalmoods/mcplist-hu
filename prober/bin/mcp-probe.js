#!/usr/bin/env node
// Hivatalos MCP szerverek mérése a helyi SQLite-ba.
// Használat: node bin/mcp-probe.js <targets.json>   ([{host, docsUrl, endpointUrl?}] vagy a web/ katalógusa)
'use strict';

const fs = require('fs');
const { loadConfig } = require('../src/config');
const { SqliteSink } = require('../src/sinks/sqlite');
const { makeLookup } = require('../src/dns');
const { probeServer } = require('../src/mcp/probe');
const { McpStore } = require('../src/mcp/store');
const site = require('../../web/site.json');

(async () => {
  const file = process.argv[2];
  if (!file) { console.error('használat: node bin/mcp-probe.js <targets.json>'); process.exit(2); }
  const cfg = {
    ...loadConfig(),
    userAgent: process.env.MCP_USER_AGENT || `MCPListHU-Bot/0.1 (+${site.url}/meres)`,
    robotsTokens: ['mcplisthu-bot'],
    mcpTimeoutMs: Number(process.env.MCP_TIMEOUT_MS || 15000),
  };
  cfg.lookup = makeLookup(undefined, cfg);
  const input = JSON.parse(fs.readFileSync(file, 'utf8'));
  const queue = (Array.isArray(input) ? input : input.entries).map(({ host, docsUrl, endpointUrl }) => ({ host, docsUrl, endpointUrl: endpointUrl ?? null }));

  const sink = new SqliteSink(cfg.dbPath);
  const store = new McpStore(sink);
  const runId = `${new Date().toISOString()}/tiermcp`;
  sink.startRun({ runId, tier: 'mcp', seeded: queue.length });
  console.log(`MCP mérés: ${queue.length} szolgáltató · UA: ${cfg.userAgent}`);
  let status = 'aborted';
  try {
    await Promise.all(Array.from({ length: Math.max(4, cfg.concurrency) }, async () => {
      for (let t; (t = queue.shift());) {
        const row = store.save(await probeServer(t, cfg), runId);
        console.log(`  ${row.level ?? '✗'} ${row.host} — ${row.endpoint_url ?? 'nincs végpont'} [${row.auth}] ${row.last_error ?? ''}`);
      }
    }));
    status = 'done';
  } finally {
    sink.finishRun({ runId, status });
    console.log(`összegzés: ${JSON.stringify(sink.runSummary(runId))}`);
    sink.close();
  }
})().catch((err) => { console.error('végzetes hiba:', err); process.exit(2); });
