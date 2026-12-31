-- 0001_init visszagörgetése (kézi).
DROP INDEX IF EXISTS idx_mcp_tools_live;
DROP INDEX IF EXISTS idx_mcp_servers_level;
DROP TABLE IF EXISTS mcp_tools;
DROP TABLE IF EXISTS mcp_servers;
DROP TABLE IF EXISTS probe_runs;
