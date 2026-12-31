-- mcplist.hu — 0001_init
-- Szolgáltatók hivatalos MCP szerverei. Idempotens (IF NOT EXISTS mindenhol), minden megnyitáskor lefut.

-- Egy mérési futás.
CREATE TABLE IF NOT EXISTS probe_runs (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id              TEXT NOT NULL UNIQUE,       -- pl. '2026-09-07T21:00:00Z/tierA'
  tier                TEXT NOT NULL,              -- mindig 'mcp'
  status              TEXT NOT NULL,              -- 'running' | 'done' | 'aborted'
  started_at          TEXT NOT NULL,
  finished_at         TEXT,
  domains_seeded      INTEGER NOT NULL DEFAULT 0, -- a seed listában ennyi volt
  domains_prefiltered INTEGER NOT NULL DEFAULT 0, -- statikus előszűrőn átment (Tier B)
  domains_probed      INTEGER NOT NULL DEFAULT 0, -- böngészővel megnyitva
  hits                INTEGER NOT NULL DEFAULT 0,
  errors              INTEGER NOT NULL DEFAULT 0,
  robots_blocked      INTEGER NOT NULL DEFAULT 0,
  notes               TEXT
);

CREATE TABLE IF NOT EXISTS mcp_servers (
  host               TEXT PRIMARY KEY,
  docs_url           TEXT NOT NULL,      -- ember adta meg
  docs_final_url     TEXT,               -- átirányítások után
  docs_http_status   INTEGER,
  docs_title         TEXT,
  docs_description   TEXT,
  docs_lang          TEXT,
  docs_mentions_mcp  INTEGER NOT NULL DEFAULT 0,
  endpoint_url       TEXT,
  transport          TEXT,               -- 'streamable-http' | 'sse' | 'stdio' | NULL = nem tudjuk
  auth               TEXT NOT NULL DEFAULT 'unknown',  -- 'none' | 'oauth' | 'api-key' | 'unknown'
  level              TEXT,               -- 'documented' | 'auth-verified' | 'protocol-verified' | NULL
  server_info        TEXT,               -- JSON string
  protocol_version   TEXT,
  tool_count         INTEGER NOT NULL DEFAULT 0,
  first_seen_at      TEXT NOT NULL,
  last_probe_at      TEXT NOT NULL,
  first_ok_at        TEXT,
  last_ok_at         TEXT,
  endpoint_ok_at     TEXT,               -- a végpont utolsó sikeres mérése
  -- Csak a bizonyító erejű kudarc számít: a dokumentáció betöltött, de már nem említ MCP-t.
  -- Timeout, robots-tiltás és HTTP-hiba nem növeli.
  miss_streak        INTEGER NOT NULL DEFAULT 0,
  http_status        INTEGER,            -- a végpont válasza
  last_error         TEXT,
  last_run_id        TEXT
);

-- Eszközt sosem törlünk, csak removed_at-ot állítunk (mint a `tools` táblában).
CREATE TABLE IF NOT EXISTS mcp_tools (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  host            TEXT NOT NULL REFERENCES mcp_servers(host) ON DELETE CASCADE,
  name            TEXT NOT NULL,
  title           TEXT,
  description     TEXT,
  input_schema    TEXT,
  annotations     TEXT,
  first_seen_at   TEXT NOT NULL,
  last_seen_at    TEXT NOT NULL,
  removed_at      TEXT,
  UNIQUE (host, name)
);

CREATE INDEX IF NOT EXISTS idx_mcp_servers_level ON mcp_servers(level, last_ok_at);
CREATE INDEX IF NOT EXISTS idx_mcp_tools_live    ON mcp_tools(host, removed_at);
