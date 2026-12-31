// Az MCP ág tárolása ugyanabban a SQLite-ban (db/migrations/0003_mcp.sql), és az export.
'use strict';

// Ennyi napig őrizzük a végpont korábbi szintjét, ha a mérés nem dönthető el (timeout, robots, 5xx).
const ENDPOINT_GRACE_DAYS = 14;
const VERSION = 1;
const json = (v) => (v == null ? null : JSON.stringify(v));
const parse = (s) => (s ? JSON.parse(s) : null);

/** Az előző sorból és a friss mérésből a következő sor. Tiszta függvény. */
function nextRow(prev, r, runId) {
  const { docs, endpoint } = r;
  const now = r.probedAt;
  // Más végpontra vagy dokumentációra cserélt bejegyzésnél a régi bizonyíték nem öröklődik.
  if (prev && prev.docs_url !== r.docsUrl) prev = { first_seen_at: prev.first_seen_at, endpoint_url: prev.endpoint_url, endpoint_ok_at: prev.endpoint_ok_at, level: prev.level, auth: prev.auth, transport: prev.transport, server_info: prev.server_info, protocol_version: prev.protocol_version };
  const sameEndpoint = prev && prev.endpoint_url === (r.endpointUrl ?? null);
  const loaded = !docs.error;
  const documented = loaded && docs.mentionsMcp;

  const undecided = endpoint && !endpoint.ok && (endpoint.status == null || endpoint.status === 429 || endpoint.status >= 500);
  const keep = undecided && sameEndpoint && prev.endpoint_ok_at &&
    Date.parse(now) - Date.parse(prev.endpoint_ok_at) <= ENDPOINT_GRACE_DAYS * 864e5;
  const measured = endpoint?.ok ?? (documented ? 'documented' : null);
  const misses = measured ? 0 : (prev?.miss_streak ?? 0) + (loaded && !docs.mentionsMcp ? 1 : 0);
  // Egyetlen kudarc nem írja felül az utolsó ismert szintet; a lap a last_ok_at dátumát mutatja mellette.
  const level = measured ? (keep ? prev.level : measured) : misses >= 2 ? null : prev?.level ?? null;
  const carried = endpoint?.ok ? null : keep || !measured ? prev : null;

  return {
    host: r.host,
    docs_url: r.docsUrl,
    docs_final_url: loaded ? docs.finalUrl : prev?.docs_final_url ?? null,
    docs_http_status: docs.status ?? null,
    docs_title: loaded ? docs.title : prev?.docs_title ?? null,
    docs_description: loaded ? docs.description : prev?.docs_description ?? null,
    docs_lang: loaded ? docs.lang : prev?.docs_lang ?? null,
    docs_mentions_mcp: loaded ? Number(docs.mentionsMcp) : prev?.docs_mentions_mcp ?? 0,
    endpoint_url: r.endpointUrl ?? null,
    transport: endpoint?.ok ? 'streamable-http' : carried?.transport ?? null,
    auth: endpoint?.ok ? endpoint.auth : carried?.auth ?? 'unknown',
    level,
    server_info: endpoint?.ok ? json(endpoint.serverInfo) : carried?.server_info ?? null,
    protocol_version: endpoint?.ok ? endpoint.protocolVersion ?? null : carried?.protocol_version ?? null,
    first_seen_at: prev?.first_seen_at ?? now,
    last_probe_at: now,
    first_ok_at: prev?.first_ok_at ?? (measured ? now : null),
    last_ok_at: measured ? now : prev?.last_ok_at ?? null,
    endpoint_ok_at: endpoint?.ok ? now : sameEndpoint ? prev.endpoint_ok_at ?? null : null,
    miss_streak: misses,
    http_status: endpoint?.status ?? null,
    last_error: [docs.error && `docs:${docs.error}`, endpoint?.error && `endpoint:${endpoint.error}`].filter(Boolean).join(' ') || null,
    last_run_id: runId,
  };
}

class McpStore {
  constructor(sink) { this.sink = sink; this.db = sink.db; }

  save(r, runId) {
    const prev = this.db.prepare('SELECT * FROM mcp_servers WHERE host=?').get(r.host);
    const row = nextRow(prev, r, runId);
    const cols = Object.keys(row);
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db.prepare(`INSERT INTO mcp_servers (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})
        ON CONFLICT(host) DO UPDATE SET ${cols.slice(1).map((c) => `${c}=excluded.${c}`).join(',')}`).run(...Object.values(row));
      // Eszköz csak sikeres listázás alapján tűnhet el.
      if (r.endpoint?.tools) this.saveTools(r.host, r.endpoint.tools, r.probedAt);
      this.db.prepare('UPDATE mcp_servers SET tool_count=(SELECT COUNT(*) FROM mcp_tools WHERE host=? AND removed_at IS NULL) WHERE host=?').run(r.host, r.host);
      this.db.prepare(`UPDATE probe_runs SET domains_probed=domains_probed+1, hits=hits+?, errors=errors+?, robots_blocked=robots_blocked+? WHERE run_id=?`)
        .run(Number(row.last_ok_at === r.probedAt), Number(!!row.last_error), Number(/robots/.test(row.last_error || '')), runId);
      this.db.exec('COMMIT');
    } catch (err) { this.db.exec('ROLLBACK'); throw err; }
    return row;
  }

  saveTools(host, tools, now) {
    const put = this.db.prepare(`INSERT INTO mcp_tools (host,name,title,description,input_schema,annotations,first_seen_at,last_seen_at)
      VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(host,name) DO UPDATE SET title=excluded.title, description=excluded.description,
      input_schema=excluded.input_schema, annotations=excluded.annotations, last_seen_at=excluded.last_seen_at, removed_at=NULL`);
    for (const t of tools) put.run(host, t.name, t.title, t.description, json(t.inputSchema), json(t.annotations), now, now);
    this.db.prepare('UPDATE mcp_tools SET removed_at=? WHERE host=? AND removed_at IS NULL AND last_seen_at<>?').run(now, host, now);
  }

  snapshot(generatedAt = new Date().toISOString()) {
    const tools = this.db.prepare('SELECT * FROM mcp_tools ORDER BY host, name').all();
    const servers = this.db.prepare('SELECT * FROM mcp_servers ORDER BY host').all().map((s) => ({
      host: s.host,
      docs: {
        url: s.docs_url, finalUrl: s.docs_final_url, httpStatus: s.docs_http_status, title: s.docs_title,
        description: s.docs_description, lang: s.docs_lang, mentionsMcp: !!s.docs_mentions_mcp,
      },
      endpointUrl: s.endpoint_url, transport: s.transport, auth: s.auth, level: s.level,
      serverInfo: parse(s.server_info), protocolVersion: s.protocol_version, toolCount: s.tool_count,
      firstSeenAt: s.first_seen_at, lastProbeAt: s.last_probe_at, firstOkAt: s.first_ok_at, lastOkAt: s.last_ok_at,
      endpointOkAt: s.endpoint_ok_at, missStreak: s.miss_streak, httpStatus: s.http_status, lastError: s.last_error,
      tools: tools.filter((t) => t.host === s.host).map((t) => ({
        name: t.name, title: t.title, description: t.description, inputSchema: parse(t.input_schema),
        annotations: parse(t.annotations), firstSeenAt: t.first_seen_at, lastSeenAt: t.last_seen_at, removedAt: t.removed_at,
      })),
    }));
    return {
      version: VERSION, generatedAt,
      attribution: {
        producedBy: 'mcplist.hu, Cre-Art Stúdió Bt.',
        note: 'A mérés soha nem hív meg eszközt, csak felderít. Az eszközök neve és leírása a szolgáltatóké.',
      },
      servers,
    };
  }
}

module.exports = { McpStore, nextRow, ENDPOINT_GRACE_DAYS };
