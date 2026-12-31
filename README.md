# mcplist.hu

Magyar szolgáltatások hivatalos **MCP szervereinek** katalógusa.
Élő oldal: [mcplist.hu](https://mcplist.hu)

Egy MCP szerverrel az AI asszisztensed, például a Claude vagy a ChatGPT, közvetlenül használhat egy
szolgáltatást. Ide csak olyan szerver kerül, amelyet maga a szolgáltató ad ki. A katalógust hetente
újramérjük: a mérés lekéri az eszközök listáját, de egyiket sem hívja meg.

Weboldalt keresel, amelyet az AI ügynök a böngésződben használ? Azokat a testvéroldal gyűjti:
[webmcp.hu](https://webmcp.hu) ([forráskód](https://github.com/naturalmoods/webmcp-hu)).

## Hiányzik egy szolgáltatás?

Küldd be az [mcplist.hu/bekuldes](https://mcplist.hu/bekuldes) űrlapon. Hibát vagy javaslatot issue-ban várunk.

## Futtatás

Node 22 vagy újabb kell hozzá.

```bash
cd web
npm ci
npm run dev
```

## Felépítés

| | |
|---|---|
| [`web/`](web/README.md) | az oldal (Astro, Cloudflare Pages), a kurált katalógus és a bekerülési szabályok |
| [`prober/`](prober/README.md) | a mérés |
| [`snapshot/`](snapshot/README.md) | a mérések nyers eredménye |
| [`ops/`](ops/README.md) | a heti automatikus futás |
| `db/` | adatbázisséma |

## Licenc

Készíti a [Cre-Art Stúdió Bt.](https://creart.hu)

- **Kód** (`prober/`, `web/`, `ops/`, `db/`): [MIT](LICENSE).
- **Kurált katalógusadat** (`web/src/data/catalog.json` kurált mezői): [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.hu).
  Felhasználáskor hivatkozz az mcplist.hu-ra.
- **Nem a mieink, ezért egyik licenc alá sem tartoznak:** a szolgáltatók logói (`web/public/site-icons/`), nevei és
  védjegyei, valamint a mért oldalcímek, leírások és eszközleírások (`snapshot/`).
