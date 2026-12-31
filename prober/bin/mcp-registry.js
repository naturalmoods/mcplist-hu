#!/usr/bin/env node
// Az előző sikeres futás óta frissült magyar szerverek a hivatalos MCP jegyzékből: review állapotban a
// katalógusba, és felsorolva a kimenetre (a heti PR leírásába). Hibánál semmit nem ír, és 1-gyel lép ki.
// Használat: node bin/mcp-registry.js
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { candidates, fetchUpdated, report } = require('../src/mcp/registry');
const site = require('../../web/site.json');

const WEB = path.join(__dirname, '..', '..', 'web');
const CATALOG = path.resolve(process.env.CATALOG_FILE || path.join(WEB, 'src', 'data', 'catalog.json'));
const STATE = path.resolve(process.env.REGISTRY_STATE || path.join(WEB, '..', 'snapshot', 'registry.json'));

(async () => {
  const { updatedSince } = JSON.parse(fs.readFileSync(STATE, 'utf8'));
  if (Number.isNaN(Date.parse(updatedSince))) throw new Error(`hibás updatedSince: ${STATE}`);
  // A lekérés kezdete a következő időszak eleje: ami közben frissül, azt a következő futás hozza.
  const startedAt = new Date().toISOString();
  const items = await fetchUpdated(updatedSince, {
    api: process.env.REGISTRY_API || undefined,
    userAgent: `MCPListHU-Bot/0.1 (+${site.url}/meres)`,
  });
  const list = candidates(items, JSON.parse(fs.readFileSync(CATALOG, 'utf8')).entries);
  for (const c of list.filter((x) => x.host)) {
    try {
      // Az ellenőrzés és a review állapot egy helyen, a katalóguseszközben van.
      execFileSync(process.execPath, ['catalog-tool.mjs', `--add=${c.host}`, `--docs=${c.docsUrl}`, `--endpoint=${c.endpointUrl}`],
        { cwd: WEB, env: { ...process.env, CATALOG_FILE: CATALOG }, stdio: ['ignore', 'ignore', 'pipe'] });
      c.added = true;
    } catch (err) { console.error(`nem vehető fel: ${JSON.stringify(c.host)}: ${JSON.stringify(String(err.stderr || err.message))}`); }
  }
  fs.writeFileSync(STATE, `${JSON.stringify({ updatedSince: startedAt }, null, 1)}\n`);
  console.log(report(list));
})().catch((err) => { console.error('a jegyzék nem olvasható:', err.message); process.exit(1); });
