# web: az mcplist.hu Astro-oldala

Magyar piacra szánt termékek **hivatalos MCP szervereinek** katalógusa. Statikus oldal, az adat
buildkor olvasódik be. Címe a `site.json`-ban van (`https://mcplist.hu`).

## Adatmodell

| | |
|---|---|
| `../snapshot/` | nyers mérés, gépi export. **Kézzel nem szerkesztjük.** |
| `public/site-icons/` | a szolgáltatók logói, 128 px PNG, `<host>.png`. A webmcp.hu `web/scripts/fetch-site-icons.mjs` szkriptjének egy másolatával készültek (2026. december 25.). A szkript csak a webmcp.hu katalógusát kezeli, új tételhez előbb paraméterezni kell. A heti mérés nem frissíti őket. Hiányzó logónál a téma ikonja látszik. |
| `src/data/webmcp.json` | a webmcp.hu publikált tételeinek másolata a kereszthivatkozásokhoz. A `scripts/refresh-webmcp.mjs` írja, a heti mérés futtatja. |
| `src/icons/` | [Phosphor](https://phosphoricons.com) ikonok, MIT licenc (`public/phosphor-license.txt`). |
| `src/data/catalog.json` | kurált katalógus: címek, név, leírás, kategória, állapot, publikálási nap (`publishedAt`, `ÉÉÉÉ-HH-NN`; publikáláskor kézzel kell beírni, nélküle vagy jövőbeli nappal a build megáll; a főoldalon a legutóbbi nap tételei 14 napig „Új” feliratot kapnak), elhagyható kulcsszavak a kereséshez (a lap nem mutatja), elhagyható `example` (`{ question, tool }`): a sorban megjelenő példakérdés, csak ha a `tool` él a mérésben, elhagyható `account` (`none` vagy `required`): kell-e fiók, a „Leírás alapján” tételeknél a szolgáltató oldala szerint; `required` akkor is, ha az eszközlista nyilvános, de a használathoz be kell lépni. |

A kettőt a `src/lib/catalog.ts` kapcsolja össze és ellenőrzi. A bejegyzés mezőit az `Entry` típus írja le.

## Bekerülési szabály

Publikálható az a bejegyzés, amelynél:

- a szerver hivatalos (`sourceType: "official"`), és a `docsUrl` végleges hostja a szolgáltatóé
  vagy annak aldomainje; ha nem, az `officialBasis` indokolja,
- a mérés legalább `documented` szintet ad ugyanazokra a címekre,
- a név szavai szerepelnek a mért címben, leírásban vagy a hostban,
- a magyar relevancia kódjait a mérés igazolja: `lang:hu`, `text:<részlet>`, `host:<részlet>`,
- a leírás az MCP kapcsolatról szól, és nem egyezik a webmcp.hu leírásával.

Minden más `review`, kötelező `stateNote`-tal. Hibánál a build megáll.

## Ellenőrzési szintek

| szint | felirat | mit jelent |
|---|---|---|
| `protocol-verified` | Szabadon elérhető, `account: "required"` mellett Belépéssel használható | a kézfogás és az eszközlista hitelesítés nélkül sikerült |
| `auth-verified` | Belépéssel használható | a végpont 401-et ad, és van érvényes OAuth metaadata |
| `documented` | Leírás alapján | a dokumentáció letölthető és említi az MCP-t |

## Parancsok

```bash
npm run dev -- --host $(tailscale ip -4)
npm run gate                       # típusellenőrzés, build + verify, Playwright
node catalog-tool.mjs              # jelentés: publikált, review, hiányzó és felesleges mérések, hibák
node catalog-tool.mjs --add pelda.hu --docs https://pelda.hu/mcp --endpoint https://pelda.hu/api/mcp
```

Új tétel felvétele után mérni és exportálni kell (`prober/bin/mcp-probe.js`, `mcp-export.js`), majd
kitölteni a kurált mezőket.

A `verify.mjs` azt nézi, hogy minden publikált bejegyzés, szint és eszköz átment-e a buildbe, és hogy
nem publikált host oldala nem került-e ki. A mérésről tett ígéret szövegét is ellenőrzi (`/meres`, adatlapok).

## Deploy

A Pages projekt (`mcplist-hu`) közvetlen feltöltésű: a merge önmagában nem frissíti az élő oldalt.

```bash
npm run gate
npx wrangler pages deploy dist --project-name mcplist-hu --branch main
hurl --test --variable url=https://mcplist.hu tests/live.hurl
```

## Domain

Az mcplist.hu zónája a Cloudflare-en van, a `www` 301-gyel az apexre irányít. A Web Analytics szkriptjét a
Cloudflare szúrja be, ezért szerepel a `static.cloudflareinsights.com` a `public/_headers` CSP-jében.
A `site.json` `url` mezőjéből dolgozik az oldal, a prober User-Agentje és a heti szkript is.
