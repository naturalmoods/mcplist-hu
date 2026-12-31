// Helyi tároló: node:sqlite (Node 22+ beépített, nulla dependency), a db/migrations sémájával.
'use strict';

const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const MIGRATIONS_DIR = path.join(__dirname, '..', '..', '..', 'db', 'migrations');

class SqliteSink {
  constructor(dbPath) {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA journal_mode = WAL');
    this.db.exec('PRAGMA foreign_keys = ON');
    this.migrate();
  }

  migrate() {
    for (const f of fs.readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort()) {
      this.db.exec(fs.readFileSync(path.join(MIGRATIONS_DIR, f), 'utf8'));
    }
  }

  startRun({ runId, tier, seeded = 0, notes = null }) {
    this.db
      .prepare(
        `INSERT INTO probe_runs (run_id, tier, status, started_at, domains_seeded, notes)
         VALUES (?,?,'running',?,?,?)
         ON CONFLICT(run_id) DO UPDATE SET status='running'`
      )
      .run(runId, tier, new Date().toISOString(), seeded, notes);
  }

  finishRun({ runId, status = 'done', notes = null }) {
    this.db
      .prepare(`UPDATE probe_runs SET status=?, finished_at=?, notes=COALESCE(?, notes) WHERE run_id=?`)
      .run(status, new Date().toISOString(), notes, runId);
  }

  runSummary(runId) {
    return this.db.prepare(`SELECT * FROM probe_runs WHERE run_id=?`).get(runId);
  }

  close() {
    this.db.close();
  }
}

module.exports = { SqliteSink };
