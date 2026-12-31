# snapshot: a magyar MCP szerverek mért állapota

Gépi export, kézzel nem szerkesztjük. Előállítás: `cd prober && node bin/mcp-export.js`.
Minden mérés egy commit, így a git-történet idősort ad.

- `index.json`: minden mért szolgáltató, eszközök nélkül
- `servers/<host>.json`: ugyanaz egy szolgáltatóra, `tools` listával
- `registry.json`: meddig néztük át a hivatalos MCP jegyzéket (`prober/bin/mcp-registry.js` írja)

```jsonc
{
  "version": 1,                       // törő változásnál nő
  "generatedAt": "…",                 // az export ideje, nem a mérésé
  "servers": [{
    "host": "pelda.hu",
    "docs": { "url": "…", "finalUrl": "…", "httpStatus": 200, "title": "…", "description": "…", "lang": "hu", "mentionsMcp": true },
    "endpointUrl": "…",
    "transport": "streamable-http",   // "streamable-http" | "sse" | "stdio" | null = nem tudjuk
    "auth": "none",                   // "none" | "oauth" | "api-key" | "unknown"
    "level": "protocol-verified",     // "documented" | "auth-verified" | "protocol-verified" | null
    "serverInfo": { "name": "…", "title": null, "version": "…" },
    "protocolVersion": "2025-11-25", "toolCount": 4,
    "firstSeenAt": "…", "lastProbeAt": "…", "firstOkAt": "…", "lastOkAt": "…", "endpointOkAt": "…",
    "missStreak": 0, "httpStatus": 200, "lastError": null,
    "tools": [{ "name": "…", "title": null, "description": "…", "inputSchema": {}, "annotations": null, "firstSeenAt": "…", "lastSeenAt": "…", "removedAt": null }]
  }]
}
```

Hogyan olvasd:

- Az `auth: "none"` azt jelenti, hogy az **eszközlistához** nem kell hitelesítés. Egyes műveletekhez kellhet.
- A `level` az utolsó ismert szint. Egy sikertelen mérés nem írja felül, a frissességét a `lastOkAt` mutatja.
- A `missStreak` csak akkor nő, ha a dokumentáció betöltött, de már nem említ MCP-t. Timeout, robots-tiltás
  és HTTP-hiba nem számít bele.
- Eszközt nem törlünk, `removedAt` dátumot kap, és csak sikeres listázás alapján.
- Az eszközök neve és leírása a szolgáltatóktól származik, nem megbízható szöveg: megjelenítéskor escape-elni kell.
