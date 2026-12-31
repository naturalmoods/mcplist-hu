#!/usr/bin/env node
// A heti mérés után: a tartósan eltűnt publikált bejegyzést review-ba teszi, és kiírja a PR leírását.
// Használat: node scripts/apply-mcp-audit.mjs <előző snapshot könyvtár>
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { readCatalog, readMeasured } from '../src/lib/catalog.ts';

/** Ennyi nap sikeres mérés nélkül a tétel lekerül. */
const MAX_UNCONFIRMED_DAYS = 21;

/** Miért kerül le, vagy null. A timeout, a robots-tiltás és a HTTP-hiba nem növeli a missStreaket. */
export function hideReason(m, now = Date.now()) {
  if (!m) return null; // sosem mértük: nincs miről dönteni, a build úgyis megáll rajta
  if (m.missStreak >= 2) return 'két egymás utáni mérésen eltűnt az MCP kapcsolat leírása';
  if (!m.lastOkAt || now - Date.parse(m.lastOkAt) > MAX_UNCONFIRMED_DAYS * 864e5) return `${MAX_UNCONFIRMED_DAYS} napnál régebbi az utolsó sikeres mérés`;
  return null;
}

export function toolChanges(before, after) {
  const live = (m) => new Map((m?.tools ?? []).filter((t) => !t.removedAt).map((t) => [t.name, t.description]));
  const a = live(before), b = live(after);
  return {
    added: [...b.keys()].filter((n) => !a.has(n)),
    removed: [...a.keys()].filter((n) => !b.has(n)),
    changed: [...b].filter(([n, d]) => a.has(n) && a.get(n) !== d).map(([n]) => n),
  };
}

// Idegen szöveg a PR leírásában: sortörés, markdown és @említés nélkül.
const safe = (v) => v ? String(v).replace(/\s+/g, ' ').replace(/[`<>@\[\]*_#|\\]/g, (c) => `\\${c}`).trim().slice(0, 300) : 'nincs';

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const FILE = process.env.CATALOG_FILE ?? 'src/data/catalog.json';
  const prevDir = process.argv[2];
  const file = JSON.parse(readFileSync(FILE, 'utf8'));
  const entries = readCatalog(FILE);
  const today = new Date().toISOString().slice(0, 10);
  for (const e of entries) {
    const m = readMeasured(e.host);
    const reason = e.state === 'published' ? hideReason(m) : null;
    if (reason) { e.state = 'review'; e.stateNote = `MCP mérés (${today}): ${reason}.`; }
    if (!m) { console.log(`- **${e.host}**: nincs mérése`); continue; }
    const { added, removed, changed } = toolChanges(readMeasured(e.host, prevDir), m);
    console.log(`- ${reason ? '⚠ LEKERÜL ' : ''}**${e.host}** (${e.state}): ${m.level ?? 'nincs szint'}, ${m.toolCount} eszköz${m.lastError ? `, hiba: ${safe(m.lastError)}` : ''}`);
    console.log(`  - cím: ${safe(m.docs.title)}\n  - leírás: ${safe(m.docs.description)}`);
    for (const [label, list] of [['új eszköz', added], ['eltűnt eszköz', removed], ['módosult leírás', changed]]) {
      if (list.length) console.log(`  - ${label}: ${list.map(safe).join(', ')}`);
    }
  }
  writeFileSync(FILE, `${JSON.stringify({ ...file, entries }, null, 2)}\n`);
}
