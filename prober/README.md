# prober: az MCP szerverek mérése

```bash
cd prober
node bin/mcp-probe.js ../web/src/data/catalog.json   # mérés → data/mcplist.sqlite
node bin/mcp-export.js                               # → snapshot/
npm test
```

Szolgáltatónként letölti a megadott dokumentációs oldalt, és ha van ismert végpont, elvégzi az MCP
kézfogást és elkéri az eszközlistát. **Eszközt nem hívunk meg**, be sem lépünk, csomagot nem telepítünk.
A robots.txt a végpontra is érvényes. A User-Agent `MCPListHU-Bot`, felülírható az `MCP_USER_AGENT`
változóval. Csak publikus IP-címre kapcsolódik, az átirányításoknál is, és a TLS-tanúsítványt mindig ellenőrzi.
Bekerülési szabály és szintek: [`web/README.md`](../web/README.md).
