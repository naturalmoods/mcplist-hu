// Minden konfiguráció környezeti változóból jön.
'use strict';

const num = (v, d) => (v === undefined || v === '' ? d : Number(v));
const bool = (v, d) => (v === undefined || v === '' ? d : /^(1|true|yes|on)$/i.test(v));

function loadConfig(env = process.env) {
  return {
    concurrency: num(env.CONCURRENCY, 2),
    respectRobots: bool(env.RESPECT_ROBOTS, true),
    robotsTimeoutMs: num(env.ROBOTS_TIMEOUT_MS, 8000),
    dnsConcurrency: num(env.DNS_CONCURRENCY, 40),
    dnsTimeoutMs: num(env.DNS_TIMEOUT_MS, 3000),
    dnsServers: env.DNS_SERVERS ? env.DNS_SERVERS.split(',').map((s) => s.trim()).filter(Boolean) : null,
    systemDns: bool(env.SYSTEM_DNS, false),
    skipDnsVerify: bool(env.SKIP_DNS_VERIFY, false),
    prefilterTimeoutMs: num(env.PREFILTER_TIMEOUT_MS, 12000),
    dbPath: env.DB_PATH || new URL('../../data/mcplist.sqlite', `file://${__filename}`).pathname,
  };
}

module.exports = { loadConfig };
