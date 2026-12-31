# ops: heti automatikus mérés

Az `ops/mcplist-heti.sh` szerda hajnalban méri újra a katalógus minden tételét, és PR-t nyit. Két
egymás utáni bizonyított eltűnés vagy 21 napnál régebbi utolsó siker után a tétel `review`-ba kerül.

A mérés után a `prober/bin/mcp-registry.js` átnézi a hivatalos MCP jegyzék legutóbbi sikeres futás óta
frissült tételeit, és az új magyar szolgáltatókat a PR leírásában sorolja fel. Ahol webhely és végpont is
van, a tétel `review` állapotban a katalógusba kerül, publikálni csak ember tudja. Ha a megadott webhely
kódtárhely (pl. GitHub), a tétel csak a listára kerül. Az időszak kezdete a
`snapshot/registry.json`-ban áll; sikertelen lekérésnél vagy be nem olvasztott PR-nél nem lép tovább.

```bash
git clone https://github.com/naturalmoods/mcplist-hu ~/mcplist-hu && cd ~/mcplist-hu
gh auth login && gh auth setup-git            # push és PR-nyitás
(cd web && npx playwright install --with-deps chromium)
# A mérési adatbázis nincs a repóban, át kell másolni: data/mcplist.sqlite
mkdir -p ~/.config/systemd/user && cp ops/mcplist-heti.{service,timer} ~/.config/systemd/user/
# ha a node mise-ből vagy nvm-ből jön: systemctl --user edit mcplist-heti.service, Environment=PATH=…
systemctl --user daemon-reload && systemctl --user enable --now mcplist-heti.timer
```
